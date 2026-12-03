export type WebhookErrorCode = "signature_rejected" | "invalid_event_id" | "invalid_json";

// A request refused before it reaches a use case. Carries the HTTP status and
// a short machine-readable code for the sender.
export class WebhookRequestError extends Error {
  readonly statusCode: number;
  readonly code: WebhookErrorCode;
  readonly detail: Readonly<Record<string, string>>;

  constructor(
    statusCode: number,
    code: WebhookErrorCode,
    detail: Readonly<Record<string, string>> = {},
  ) {
    super(code);
    this.name = "WebhookRequestError";
    this.statusCode = statusCode;
    this.code = code;
    this.detail = detail;
  }
}
