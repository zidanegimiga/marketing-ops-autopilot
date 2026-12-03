import {
  eventIdHeaderName,
  signatureHeaderName,
  signWebhook,
} from "../modules/webhooks/domain/webhook-signature.ts";

export interface OutgoingWebhook {
  readonly baseUrl: string;
  readonly workflow: string;
  readonly eventId: string;
  readonly body: string;
  readonly secret: string;
  readonly now: Date;
}

export interface PreparedRequest {
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string;
}

// Signs a body exactly as it will be sent, the same way n8n is set up to.
export function prepareSignedWebhook(webhook: OutgoingWebhook): PreparedRequest {
  const signature = signWebhook(
    { eventId: webhook.eventId, rawBody: Buffer.from(webhook.body) },
    webhook.secret,
    webhook.now,
  );
  return {
    url: new URL(`/webhooks/${webhook.workflow}`, webhook.baseUrl).toString(),
    headers: {
      "content-type": "application/json",
      [eventIdHeaderName]: webhook.eventId,
      [signatureHeaderName]: signature,
    },
    body: webhook.body,
  };
}
