import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { z } from "zod";
import { prepareWebsiteFormRequest } from "./website-form-request.ts";

const usage = `Usage: pnpm send-form <form.json> [--submission-id <id>] [--url <form webhook url>]

Plays the website: signs the form fields with FORM_SIGNING_SECRET from .env and
posts them to the n8n lead form webhook. Each send gets a new submission id
unless one is given; sending the same id twice starts one run.`;

const environmentSchema = z.object({
  FORM_SIGNING_SECRET: z
    .string({ error: "FORM_SIGNING_SECRET is not set in .env" })
    .min(32, { error: "FORM_SIGNING_SECRET must be at least 32 characters" }),
  N8N_PORT: z.string().default("5678"),
});

const fieldsSchema = z.record(z.string(), z.unknown(), {
  error: "The form file must hold one JSON object of fields",
});

async function send(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { "submission-id": { type: "string" }, url: { type: "string" } },
  });
  const [formPath] = positionals;
  if (formPath === undefined) {
    console.error(usage);
    process.exitCode = 1;
    return;
  }

  const environment = environmentSchema.parse(process.env);
  // pnpm runs this from the package folder; paths are relative to where it was called.
  const contents = await readFile(resolve(process.env.INIT_CWD ?? process.cwd(), formPath), "utf8");
  const request = prepareWebsiteFormRequest({
    url: values.url ?? `http://127.0.0.1:${environment.N8N_PORT}/webhook/lead-form`,
    fields: fieldsSchema.parse(JSON.parse(contents)),
    submissionId: values["submission-id"] ?? `manual-${Date.now()}`,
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
