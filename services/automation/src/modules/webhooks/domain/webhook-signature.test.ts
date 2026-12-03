import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { type SignatureCheck, signWebhook, verifyWebhookSignature } from "./webhook-signature.ts";

const secret = "test-signing-secret-0123456789abcdef";
const signedAt = new Date("2026-12-07T15:00:00.000Z");
const content = {
  eventId: "form-submission-41",
  rawBody: Buffer.from('{"email":"jordan@example.com"}'),
};

function checkFor(header: string | undefined, overrides: Partial<SignatureCheck> = {}) {
  return verifyWebhookSignature({
    ...content,
    header,
    secret,
    now: signedAt,
    toleranceSeconds: 300,
    ...overrides,
  });
}

describe("signWebhook", () => {
  it("signs the timestamp, event id and raw body with HMAC SHA-256", () => {
    const expected = createHmac("sha256", secret)
      .update('1796655600.form-submission-41.{"email":"jordan@example.com"}')
      .digest("hex");

    expect(signWebhook(content, secret, signedAt)).toBe(`t=1796655600,v1=${expected}`);
  });
});

describe("verifyWebhookSignature", () => {
  const validHeader = signWebhook(content, secret, signedAt);

  it("accepts a fresh signature over the same content", () => {
    expect(checkFor(validHeader)).toEqual({ accepted: true });
  });

  it("accepts a signature within the tolerance on either side of the clock", () => {
    expect(checkFor(validHeader, { now: new Date("2026-12-07T15:05:00.000Z") })).toEqual({
      accepted: true,
    });
    expect(checkFor(validHeader, { now: new Date("2026-12-07T14:55:00.000Z") })).toEqual({
      accepted: true,
    });
  });

  it.each([undefined, ""])("rejects a missing header (%s)", (header) => {
    expect(checkFor(header)).toEqual({ accepted: false, reason: "missing" });
  });

  it.each([
    "v1=abc",
    "t=1796655600",
    `t=soon,v1=${"a".repeat(64)}`,
    `t=1796655600,v1=${"a".repeat(63)}`,
    `t=1796655600,v1=${"G".repeat(64)}`,
  ])("rejects a malformed header: %s", (header) => {
    expect(checkFor(header)).toEqual({ accepted: false, reason: "malformed" });
  });

  it("rejects a signature older than the tolerance", () => {
    const later = new Date("2026-12-07T15:05:01.000Z");

    expect(checkFor(validHeader, { now: later })).toEqual({ accepted: false, reason: "expired" });
  });

  it("rejects a signature dated too far in the future", () => {
    const earlier = new Date("2026-12-07T14:54:59.000Z");

    expect(checkFor(validHeader, { now: earlier })).toEqual({ accepted: false, reason: "expired" });
  });

  it("rejects a changed body", () => {
    const tampered = Buffer.from('{"email":"someone-else@example.com"}');

    expect(checkFor(validHeader, { rawBody: tampered })).toEqual({
      accepted: false,
      reason: "mismatch",
    });
  });

  it("rejects the same body replayed under a new event id", () => {
    expect(checkFor(validHeader, { eventId: "form-submission-42" })).toEqual({
      accepted: false,
      reason: "mismatch",
    });
  });

  it("rejects a signature made with another secret", () => {
    const forged = signWebhook(content, "a-different-secret-0123456789abcdef", signedAt);

    expect(checkFor(forged)).toEqual({ accepted: false, reason: "mismatch" });
  });
});
