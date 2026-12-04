import { expect, it, vi } from "vitest";
import { buildAutomationService } from "./composition-root.ts";
import { loadConfiguration } from "./configuration/load-configuration.ts";
import { createScriptedModelProvider } from "./modules/models/testing/scripted-model-provider.ts";
import {
  signedWebhookRequest,
  testSigningSecret,
} from "./modules/webhooks/testing/signed-webhook-request.ts";

const consoleToken = "test-console-token-0123456789abcdef";

it("builds the weekly report from the sample exports when the schedule calls", async () => {
  const modelProvider = createScriptedModelProvider([
    JSON.stringify({
      headlineNote: "Storm searches picked up.",
      highlights: [
        { row: "google_ads leads", note: "The storm repair campaign is working." },
        { row: "organic_search leads", note: "Search keeps bringing steady work." },
      ],
      watchNote: "Meta leads cost more to win.",
    }),
  ]);
  const service = buildAutomationService(
    loadConfiguration({
      NODE_ENV: "test",
      LOG_LEVEL: "silent",
      RUN_STORE: "memory",
      WEBHOOK_SIGNING_SECRET: testSigningSecret,
      CONSOLE_API_TOKEN: consoleToken,
    }),
    { modelProvider },
  );

  const accepted = await service.inject(
    signedWebhookRequest({
      workflow: "weekly-report",
      eventId: "weekly-report-2026-12-07",
      body: JSON.stringify({ week: "2026-11-30" }),
      signedAt: new Date(),
    }),
  );
  const { runId } = accepted.json<{ runId: string }>();
  const show = async () =>
    (
      await service.inject({
        method: "GET",
        url: `/api/console/runs/${runId}`,
        headers: { authorization: `Bearer ${consoleToken}` },
      })
    ).json();
  await vi.waitFor(async () => expect((await show()).run.status).toBe("succeeded"));
  const { run, steps } = await show();
  await service.close();

  expect(accepted.statusCode).toBe(202);
  expect(run).toMatchObject({ workflow: "weekly-report", minutesSaved: 180 });
  expect(steps.map((step: { name: string }) => step.name)).toContain("post-report");
  // No sheet is configured, so the last step records that it skipped.
  expect(steps.at(-1)).toMatchObject({
    name: "update-sheet",
    status: "succeeded",
    output: { status: "skipped", reason: "REPORT_SHEET is none" },
  });
});
