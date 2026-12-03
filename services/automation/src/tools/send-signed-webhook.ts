import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { z } from "zod";
import { prepareSignedWebhook } from "./signed-webhook-request.ts";

const usage = `Usage: pnpm send-webhook <workflow> <payload.json> [--event-id <id>] [--url <base url>]

Signs the payload with WEBHOOK_SIGNING_SECRET from .env and posts it to the
automation service, the same way n8n does.`;

const environmentSchema = z.object({
  WEBHOOK_SIGNING_SECRET: z
    .string({ error: "WEBHOOK_SIGNING_SECRET is not set in .env" })
    .min(32, { error: "WEBHOOK_SIGNING_SECRET must be at least 32 characters" }),
  HTTP_PORT: z.string().default("3000"),
});

async function send(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { "event-id": { type: "string" }, url: { type: "string" } },
  });
  const [workflow, payloadPath] = positionals;
  if (workflow === undefined || payloadPath === undefined) {
    console.error(usage);
    process.exitCode = 1;
    return;
  }

  const environment = environmentSchema.parse(process.env);
  // pnpm runs this from the package folder; paths are relative to where it was called.
  const body = await readFile(resolve(process.env.INIT_CWD ?? process.cwd(), payloadPath), "utf8");
  const request = prepareSignedWebhook({
    baseUrl: values.url ?? `http://127.0.0.1:${environment.HTTP_PORT}`,
    workflow,
    eventId: values["event-id"] ?? `manual-${Date.now()}`,
    body,
    secret: environment.WEBHOOK_SIGNING_SECRET,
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
