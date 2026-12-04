import { createHmac } from "node:crypto";

export const formSignatureHeaderName = "x-form-signature";

export interface WebsiteFormSubmission {
  readonly url: string;
  // The form's fields, without the submission id.
  readonly fields: Readonly<Record<string, unknown>>;
  readonly submissionId: string;
  readonly secret: string;
  readonly now: Date;
}

export interface PreparedFormRequest {
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string;
}

// Posts a submission the way the website's form plugin does: the fields with a
// submission id, signed with HMAC SHA-256 over "<t>.<raw body>".
export function prepareWebsiteFormRequest(submission: WebsiteFormSubmission): PreparedFormRequest {
  const body = JSON.stringify({ submissionId: submission.submissionId, ...submission.fields });
  return signedWebsiteRequest(submission.url, body, submission.secret, submission.now);
}

// The website signs everything it sends to n8n the same way, with
// FORM_SIGNING_SECRET.
export function signedWebsiteRequest(
  url: string,
  body: string,
  secret: string,
  now: Date,
): PreparedFormRequest {
  const timestamp = Math.floor(now.getTime() / 1000);
  const signature = createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
  return {
    url,
    headers: {
      "content-type": "application/json",
      [formSignatureHeaderName]: `t=${timestamp},v1=${signature}`,
    },
    body,
  };
}
