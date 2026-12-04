import { describe, expect, it } from "vitest";
import { buildAutomationService } from "./composition-root.ts";
import { loadConfiguration } from "./configuration/load-configuration.ts";
import { createCountingCrm, createSampleWorkflow } from "./modules/runs/testing/sample-workflow.ts";
import {
  signedWebhookRequest,
  testSigningSecret,
} from "./modules/webhooks/testing/signed-webhook-request.ts";

function buildWithSampleWorkflow() {
  const crm = createCountingCrm();
  const service = buildAutomationService(
    loadConfiguration({
      NODE_ENV: "test",
      LOG_LEVEL: "silent",
      RUN_STORE: "memory",
      WEBHOOK_SIGNING_SECRET: testSigningSecret,
      CONSOLE_API_TOKEN: "test-console-token-0123456789abcdef",
    }),
    { workflows: [createSampleWorkflow(crm)] },
  );
  return { service, crm };
}

const leadRequest = {
  workflow: "sample-lead",
  eventId: "form-submission-41",
  body: JSON.stringify({ email: "jordan@example.com" }),
};

describe("webhook intake in the assembled service", () => {
  it("accepts a signed event, runs it in the background and finishes it before closing", async () => {
    const { service, crm } = buildWithSampleWorkflow();

    const response = await service.inject(
      signedWebhookRequest({ ...leadRequest, signedAt: new Date() }),
    );
    await service.close();

    expect(response.statusCode).toBe(202);
    expect(response.json()).toMatchObject({ status: "running", duplicate: false });
    expect(crm.calls).toHaveLength(2);
  });

  it("reports a repeated event as a duplicate and runs it once", async () => {
    const { service, crm } = buildWithSampleWorkflow();
    const request = signedWebhookRequest({ ...leadRequest, signedAt: new Date() });

    const first = await service.inject(request);
    const second = await service.inject(request);
    await service.close();

    expect(second.statusCode).toBe(200);
    expect(second.json()).toMatchObject({ runId: first.json().runId, duplicate: true });
    expect(crm.calls).toHaveLength(2);
  });

  it("rejects an unsigned event", async () => {
    const { service, crm } = buildWithSampleWorkflow();

    const response = await service.inject({
      method: "POST",
      url: "/webhooks/sample-lead",
      headers: { "content-type": "application/json", "x-autopilot-event-id": "form-1" },
      payload: leadRequest.body,
    });
    await service.close();

    expect(response.statusCode).toBe(401);
    expect(crm.calls).toEqual([]);
  });
});
