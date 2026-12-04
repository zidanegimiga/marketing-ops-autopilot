import { describe, expect, it, vi } from "vitest";
import { buildAutomationService } from "./composition-root.ts";
import { loadConfiguration } from "./configuration/load-configuration.ts";
import { permanentFailure } from "./modules/runs/domain/step-failure.ts";
import { createCountingCrm, createSampleWorkflow } from "./modules/runs/testing/sample-workflow.ts";
import {
  signedWebhookRequest,
  testSigningSecret,
} from "./modules/webhooks/testing/signed-webhook-request.ts";

const consoleToken = "test-console-token-0123456789abcdef";
const authorized = { authorization: `Bearer ${consoleToken}` };

function buildWithSampleWorkflow() {
  const crm = createCountingCrm();
  const service = buildAutomationService(
    loadConfiguration({
      NODE_ENV: "test",
      LOG_LEVEL: "silent",
      RUN_STORE: "memory",
      WEBHOOK_SIGNING_SECRET: testSigningSecret,
      CONSOLE_API_TOKEN: consoleToken,
    }),
    { workflows: [createSampleWorkflow(crm)] },
  );
  return { service, crm };
}

describe("the console in the assembled service", () => {
  it("shows a failed run, resends it once fixed and counts the time saved", async () => {
    const { service, crm } = buildWithSampleWorkflow();
    crm.failDealsWith(permanentFailure("Property 'lead_source' does not exist"));

    const accepted = await service.inject(
      signedWebhookRequest({
        workflow: "sample-lead",
        eventId: "form-submission-41",
        body: JSON.stringify({ email: "jordan@example.com" }),
        signedAt: new Date(),
      }),
    );
    const { runId } = accepted.json<{ runId: string }>();
    const runUrl = `/api/console/runs/${runId}`;
    const show = async () =>
      (await service.inject({ method: "GET", url: runUrl, headers: authorized })).json();
    await vi.waitFor(async () =>
      expect((await show()).run).toMatchObject({
        status: "dead_lettered",
        failedStep: "create-deal",
        failureReason: "Property 'lead_source' does not exist",
      }),
    );

    crm.stopFailing();
    const resend = await service.inject({
      method: "POST",
      url: `${runUrl}/resend`,
      headers: authorized,
    });
    await vi.waitFor(async () => expect((await show()).run.status).toBe("succeeded"));
    const summary = await service.inject({
      method: "GET",
      url: "/api/console/summary",
      headers: authorized,
    });
    await service.close();

    expect(resend.statusCode).toBe(202);
    expect(crm.calls.filter((call) => call.startsWith("createContact"))).toHaveLength(1);
    expect(summary.json()).toMatchObject({ minutesSaved: 12, deadLetters: 0 });
  });

  it("refuses the console API without the token", async () => {
    const { service } = buildWithSampleWorkflow();

    const response = await service.inject({ method: "GET", url: "/api/console/runs" });
    await service.close();

    expect(response.statusCode).toBe(401);
  });
});
