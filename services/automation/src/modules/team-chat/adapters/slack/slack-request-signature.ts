import { createHmac, timingSafeEqual } from "node:crypto";

// Slack's request signing: HMAC SHA-256 of "v0:<timestamp>:<raw body>" with
// the app's signing secret, sent as "v0=<hex>".
export const slackSignatureHeaderName = "x-slack-signature";
export const slackTimestampHeaderName = "x-slack-request-timestamp";

export type SlackSignatureVerdict =
  | { readonly accepted: true }
  | { readonly accepted: false; readonly reason: "missing" | "malformed" | "expired" | "mismatch" };

export interface SlackSignatureCheck {
  readonly signature: string | undefined;
  readonly timestamp: string | undefined;
  readonly rawBody: Buffer;
  readonly secret: string;
  readonly now: Date;
  readonly toleranceSeconds: number;
}

export function signSlackRequest(rawBody: Buffer, secret: string, signedAt: Date) {
  const timestamp = String(Math.floor(signedAt.getTime() / 1000));
  return { timestamp, signature: `v0=${computeSignature(rawBody, secret, timestamp)}` };
}

export function verifySlackSignature(check: SlackSignatureCheck): SlackSignatureVerdict {
  if (!check.signature || !check.timestamp) {
    return { accepted: false, reason: "missing" };
  }
  const signature = /^v0=([0-9a-f]{64})$/.exec(check.signature)?.[1];
  if (signature === undefined || !/^\d{1,12}$/.test(check.timestamp)) {
    return { accepted: false, reason: "malformed" };
  }
  const ageSeconds = Math.floor(check.now.getTime() / 1000) - Number(check.timestamp);
  if (Math.abs(ageSeconds) > check.toleranceSeconds) {
    return { accepted: false, reason: "expired" };
  }
  const expected = Buffer.from(
    computeSignature(check.rawBody, check.secret, check.timestamp),
    "hex",
  );
  const received = Buffer.from(signature, "hex");
  // Constant time, so response timing does not reveal how much of a guess was right.
  return expected.length === received.length && timingSafeEqual(expected, received)
    ? { accepted: true }
    : { accepted: false, reason: "mismatch" };
}

function computeSignature(rawBody: Buffer, secret: string, timestamp: string): string {
  return createHmac("sha256", secret).update(`v0:${timestamp}:`).update(rawBody).digest("hex");
}
