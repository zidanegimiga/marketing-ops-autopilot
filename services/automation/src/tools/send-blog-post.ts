import { readFile } from "node:fs/promises";
import { basename, resolve } from "node:path";
import { parseArgs } from "node:util";
import { z } from "zod";
import { paragraphsToHtml, prepareBlogPostRequest } from "./blog-post-request.ts";

const usage = `Usage: pnpm send-blog-post <post.json> [--post-id <id>] [--url <publish webhook url>]

Plays the website publishing a post: turns a sample post from
fixtures/blog-posts/ into HTML, signs it with FORM_SIGNING_SECRET from .env and
posts it to the n8n blog-published webhook. The post id is the file name unless
one is given; sending the same id twice drafts once.`;

const environmentSchema = z.object({
  FORM_SIGNING_SECRET: z
    .string({ error: "FORM_SIGNING_SECRET is not set in .env" })
    .min(32, { error: "FORM_SIGNING_SECRET must be at least 32 characters" }),
  N8N_PORT: z.string().default("5678"),
});

const sampleSchema = z.object(
  {
    title: z.string().min(1),
    body: z.string().min(1),
    url: z.string().optional(),
    topic: z.string().optional(),
  },
  { error: "The post file must hold a title and a body" },
);

async function send(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { "post-id": { type: "string" }, url: { type: "string" } },
  });
  const [postPath] = positionals;
  if (postPath === undefined) {
    console.error(usage);
    process.exitCode = 1;
    return;
  }

  const environment = environmentSchema.parse(process.env);
  // pnpm runs this from the package folder; paths are relative to where it was called.
  const fullPath = resolve(process.env.INIT_CWD ?? process.cwd(), postPath);
  const sample = sampleSchema.parse(JSON.parse(await readFile(fullPath, "utf8")));
  const request = prepareBlogPostRequest({
    url: values.url ?? `http://127.0.0.1:${environment.N8N_PORT}/webhook/blog-published`,
    post: {
      postId: values["post-id"] ?? basename(fullPath, ".json"),
      title: sample.title,
      ...(sample.url === undefined ? {} : { url: sample.url }),
      html: paragraphsToHtml(sample.body),
      ...(sample.topic === undefined ? {} : { topic: sample.topic }),
    },
    secret: environment.FORM_SIGNING_SECRET,
    now: new Date(),
  });

  const response = await fetch(request.url, {
    method: "POST",
    headers: request.headers,
    body: request.body,
  });
  console.info(`${response.status} ${response.statusText}\n${await response.text()}`);
  process.exitCode = response.ok ? 0 : 1;
}

send().catch((error: unknown) => {
  const message =
    error instanceof z.ZodError
      ? error.issues.map((issue) => issue.message).join("\n")
      : String(error);
  console.error(message);
  process.exitCode = 1;
});
