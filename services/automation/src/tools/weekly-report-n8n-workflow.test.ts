import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { weeklyReportInputSchema } from "../modules/reporting/application/weekly-report-workflow.ts";
import { verifyWebhookSignature } from "../modules/webhooks/domain/webhook-signature.ts";
import { findNode, readWorkflowFile, runCodeNode } from "./testing/n8n-workflow-file.ts";

// The workflow file n8n exported. Its Code node runs here with the inputs n8n
// gives it, so the request it signs is checked by the service's own code.
const workflow = readWorkflowFile("weekly-report.json");

const webhookSecret = "test-webhook-secret-0123456789abcdef";
// Monday 7 December 2026, 07:00 in Nairobi.
const now = new Date("2026-12-07T04:00:00.000Z");
// n8n's $now is a Luxon date in the instance's time zone.
const monday = {
  toFormat: (format: string) => (format === "yyyy-MM-dd" ? "2026-12-07" : `unexpected ${format}`),
};

function sign(env: Record<string, string> = { WEBHOOK_SIGNING_SECRET: webhookSecret }) {
  return runCodeNode(workflow, "Sign for the service", { json: {} }, { env, now: monday });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(now);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("the weekly report workflow in n8n", () => {
  it("runs every Monday at 07:00", () => {
    expect(findNode(workflow, "Every Monday at 07:00").parameters).toEqual({
      rule: {
        interval: [
          {
            field: "weeks",
            weeksInterval: 1,
            triggerAtDay: [1],
            triggerAtHour: 7,
            triggerAtMinute: 0,
          },
        ],
      },
    });
  });

  it("signs a request for the week that just ended that the service accepts", async () => {
    const signed = await sign();

    const verdict = verifyWebhookSignature({
      header: String(signed.signature),
      eventId: String(signed.eventId),
      rawBody: Buffer.from(String(signed.body)),
      secret: webhookSecret,
      now,
      toleranceSeconds: 300,
    });
    expect(verdict).toEqual({ accepted: true });
    expect(weeklyReportInputSchema.parse(JSON.parse(String(signed.body)))).toEqual({});
  });

  it("names the run after the day, so a second firing that Monday starts no second run", async () => {
    await expect(sign()).resolves.toMatchObject({ eventId: "weekly-report-2026-12-07" });
  });

  it("stops when the secret is missing instead of signing with nothing", async () => {
    await expect(sign({})).rejects.toThrow("WEBHOOK_SIGNING_SECRET");
  });

  it("posts to the service's weekly report webhook at the configured address", () => {
    expect(
      findNode(workflow, "Ask the automation service for the report").parameters,
    ).toMatchObject({
      method: "POST",
      url: "={{ $env.AUTOMATION_SERVICE_URL }}/webhooks/weekly-report",
      body: "={{ $json.body }}",
    });
  });

  it("holds no credentials or secret values, only the names of the variables", () => {
    expect(workflow.nodes.filter((node) => node.credentials !== undefined)).toEqual([]);
    expect(JSON.stringify(workflow)).not.toMatch(/[0-9a-f]{32,}/);
  });
});
