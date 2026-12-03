import { describe, expect, it } from "vitest";
import { verifyWebhookSignature } from "../modules/webhooks/domain/webhook-signature.ts";
import { prepareSignedWebhook } from "./signed-webhook-request.ts";

const now = new Date("2026-12-07T15:00:00.000Z");
const secret = "test-signing-secret-0123456789abcdef";

describe("prepareSignedWebhook", () => {
  const prepared = prepareSignedWebhook({
    baseUrl: "http://127.0.0.1:3000",
    workflow: "lead-follow-up",
    eventId: "manual-1",
    body: '{"email":"jordan@example.com"}\n',
    secret,
    now,
  });

  it("targets the workflow's webhook URL", () => {
    expect(prepared.url).toBe("http://127.0.0.1:3000/webhooks/lead-follow-up");
  });

  it("sends the body unchanged, so the signature covers the exact bytes", () => {
    expect(prepared.body).toBe('{"email":"jordan@example.com"}\n');
  });

  it("produces headers the service accepts", () => {
    const verdict = verifyWebhookSignature({
      header: prepared.headers["x-autopilot-signature"],
      eventId: prepared.headers["x-autopilot-event-id"] ?? "",
      rawBody: Buffer.from(prepared.body),
      secret,
      now,
      toleranceSeconds: 300,
    });

    expect(verdict).toEqual({ accepted: true });
    expect(prepared.headers["content-type"]).toBe("application/json");
  });
});
