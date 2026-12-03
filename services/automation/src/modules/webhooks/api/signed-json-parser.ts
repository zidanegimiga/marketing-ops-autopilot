import type { FastifyRequest } from "fastify";
import type { Clock } from "../../../shared/clock.ts";
import { verifyWebhookSignature } from "../domain/webhook-signature.ts";
import { readEventId, readSignature } from "./webhook-headers.ts";
import { WebhookRequestError } from "./webhook-request-error.ts";

export interface SignedJsonParserOptions {
  readonly signingSecret: string;
  readonly toleranceSeconds: number;
  readonly clock: Clock;
}

type ParserDone = (error: Error | null, body?: unknown) => void;

// Replaces Fastify's JSON parser on webhook routes: the raw bytes are checked
// against the signature first, and only parsed once they pass.
export function createSignedJsonParser(options: SignedJsonParserOptions) {
  return function parseSignedJson(request: FastifyRequest, rawBody: Buffer, done: ParserDone) {
    const eventId = readEventId(request.headers);
    if (eventId === undefined) {
      done(new WebhookRequestError(400, "invalid_event_id"));
      return;
    }

    const verdict = verifyWebhookSignature({
      header: readSignature(request.headers),
      eventId,
      rawBody,
      secret: options.signingSecret,
      now: options.clock.now(),
      toleranceSeconds: options.toleranceSeconds,
    });
    if (!verdict.accepted) {
      done(new WebhookRequestError(401, "signature_rejected", { reason: verdict.reason }));
      return;
    }

    try {
      done(null, JSON.parse(rawBody.toString("utf8")));
    } catch {
      done(new WebhookRequestError(400, "invalid_json"));
    }
  };
}
