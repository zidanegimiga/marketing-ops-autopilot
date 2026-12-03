import { createHmac, timingSafeEqual } from "node:crypto";

export const signatureHeaderName = "x-autopilot-signature";
export const eventIdHeaderName = "x-autopilot-event-id";

export const defaultToleranceSeconds = 300;

export type SignatureRejection = "missing" | "malformed" | "expired" | "mismatch";

export type SignatureVerdict =
  | { readonly accepted: true }
  | { readonly accepted: false; readonly reason: SignatureRejection };

export interface SignedContent {
  readonly eventId: string;
  readonly rawBody: Buffer;
}

export interface SignatureCheck extends SignedContent {
  readonly header: string | undefined;
  readonly secret: string;
  readonly now: Date;
  readonly toleranceSeconds: number;
}

interface ParsedSignatureHeader {
  readonly timestamp: number;
  readonly signature: string;
}

export function signWebhook(content: SignedContent, secret: string, signedAt: Date): string {
  const timestamp = Math.floor(signedAt.getTime() / 1000);
  return `t=${timestamp},v1=${computeSignature(content, secret, timestamp)}`;
}

export function verifyWebhookSignature(check: SignatureCheck): SignatureVerdict {
  if (check.header === undefined || check.header === "") {
    return rejected("missing");
  }
  const parsed = parseSignatureHeader(check.header);
  if (parsed === undefined) {
    return rejected("malformed");
  }
  if (!isFresh(parsed.timestamp, check.now, check.toleranceSeconds)) {
    return rejected("expired");
  }
  const expected = computeSignature(check, check.secret, parsed.timestamp);
  return signaturesMatch(expected, parsed.signature) ? { accepted: true } : rejected("mismatch");
}

function computeSignature(content: SignedContent, secret: string, timestamp: number): string {
  return createHmac("sha256", secret)
    .update(`${timestamp}.${content.eventId}.`)
    .update(content.rawBody)
    .digest("hex");
}

function parseSignatureHeader(header: string): ParsedSignatureHeader | undefined {
  const match = /^t=(\d{1,12}),v1=([0-9a-f]{64})$/.exec(header.trim());
  if (match?.[1] === undefined || match[2] === undefined) {
    return undefined;
  }
  return { timestamp: Number(match[1]), signature: match[2] };
}

function isFresh(timestamp: number, now: Date, toleranceSeconds: number): boolean {
  const nowSeconds = Math.floor(now.getTime() / 1000);
  return Math.abs(nowSeconds - timestamp) <= toleranceSeconds;
}

// Constant time, so response timing does not reveal how much of a guess was right.
function signaturesMatch(expected: string, received: string): boolean {
  const expectedBytes = Buffer.from(expected, "hex");
  const receivedBytes = Buffer.from(received, "hex");
  return (
    expectedBytes.length === receivedBytes.length && timingSafeEqual(expectedBytes, receivedBytes)
  );
}

function rejected(reason: SignatureRejection): SignatureVerdict {
  return { accepted: false, reason };
}
