import type { InjectOptions } from "fastify";
import {
  eventIdHeaderName,
  signatureHeaderName,
  signWebhook,
} from "../domain/webhook-signature.ts";

export const testSigningSecret = "test-signing-secret-0123456789abcdef";

export interface SignedWebhookRequest {
  readonly workflow: string;
  readonly eventId: string;
  readonly body: string;
  readonly signedAt: Date;
  readonly secret?: string;
}

// Builds a Fastify inject request signed the way a real sender signs it.
export function signedWebhookRequest(request: SignedWebhookRequest): InjectOptions {
  const signature = signWebhook(
    { eventId: request.eventId, rawBody: Buffer.from(request.body) },
    request.secret ?? testSigningSecret,
    request.signedAt,
  );
  return {
    method: "POST",
    url: `/webhooks/${request.workflow}`,
    headers: {
      "content-type": "application/json",
      [eventIdHeaderName]: request.eventId,
      [signatureHeaderName]: signature,
    },
    payload: request.body,
  };
}
