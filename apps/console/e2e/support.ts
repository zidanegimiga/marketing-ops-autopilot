import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { expect, type Page } from "@playwright/test";
import {
  consoleToken,
  fakeOllamaUrl,
  repositoryRoot,
  serviceUrl,
  webhookSecret,
} from "./settings.ts";

const run = promisify(execFile);

// An invented lead from the sample fixtures.
const leadFixture = `${repositoryRoot}fixtures/leads/gutters-runda.json`;

/**
 * Sends the lead the way n8n does, signed, with the repository's own sender.
 * Each call uses a new event id, so the service starts a new run.
 */
export async function sendLead(): Promise<string> {
  const eventId = `journey-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const { stdout } = await run(
    process.execPath,
    [
      "src/tools/send-signed-webhook.ts",
      "lead-follow-up",
      leadFixture,
      "--event-id",
      eventId,
      "--url",
      serviceUrl,
    ],
    {
      cwd: `${repositoryRoot}services/automation`,
      env: { PATH: process.env.PATH, WEBHOOK_SIGNING_SECRET: webhookSecret },
    },
  );
  const [status, body = ""] = stdout.split("\n", 2);
  expect(status, stdout).toMatch(/^202 /);
  return (JSON.parse(body) as { runId: string }).runId;
}

export interface ModelCalls {
  readonly enquiry: number;
  readonly draft: number;
}

/** Makes drafting replies fail, or work again, and starts counting calls from zero. */
export async function setDraftsFail(draftsFail: boolean): Promise<void> {
  const response = await fetch(`${fakeOllamaUrl}/fake`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ draftsFail }),
  });
  expect(response.ok).toBe(true);
}

export async function modelCalls(): Promise<ModelCalls> {
  const response = await fetch(`${fakeOllamaUrl}/fake`);
  return ((await response.json()) as { calls: ModelCalls }).calls;
}

export async function signIn(page: Page, path = "/"): Promise<void> {
  await page.goto(path);
  await page.getByLabel("Console token").fill(consoleToken);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
}
