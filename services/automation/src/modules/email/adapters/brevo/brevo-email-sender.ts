import { z } from "zod";
import { permanentFailure, transientFailure } from "../../../runs/domain/step-failure.ts";
import type { EmailSender } from "../../application/email-sender.ts";

export interface BrevoSettings {
  readonly apiKey: string;
  // Must be a sender verified in Brevo.
  readonly fromAddress: string;
  readonly timeoutMilliseconds: number;
}

const sendUrl = "https://api.brevo.com/v3/smtp/email";

const sentSchema = z.object({ messageId: z.string() });
const errorSchema = z.object({ code: z.string().optional(), message: z.string() });

// Sends through Brevo's transactional email API. The key travels in the
// api-key header and never appears in an error message.
export function createBrevoEmailSender(
  settings: BrevoSettings,
  fetchFunction: typeof fetch,
): EmailSender {
  return {
    name: "brevo",
    async send(email) {
      const response = await post(
        {
          sender: { email: settings.fromAddress, name: email.fromName },
          to: [email.to.name === null ? { email: email.to.email } : email.to],
          subject: email.subject,
          textContent: email.text,
          headers: { "X-Autopilot-Key": email.idempotencyKey },
        },
        settings,
        fetchFunction,
      );
      const body: unknown = await response.json().catch(() => undefined);
      if (!response.ok) {
        throw describeFailure(response.status, body);
      }
      const parsed = sentSchema.safeParse(body);
      if (!parsed.success) {
        throw permanentFailure("Brevo sent an answer in an unexpected shape");
      }
      return { messageId: parsed.data.messageId };
    },
  };
}

async function post(
  body: unknown,
  settings: BrevoSettings,
  fetchFunction: typeof fetch,
): Promise<Response> {
  try {
    return await fetchFunction(sendUrl, {
      method: "POST",
      headers: {
        "api-key": settings.apiKey,
        "content-type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(settings.timeoutMilliseconds),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "TimeoutError") {
      throw transientFailure(
        `Brevo did not answer within ${settings.timeoutMilliseconds / 1000} seconds`,
        error,
      );
    }
    throw transientFailure("Brevo is not reachable", error);
  }
}

function describeFailure(status: number, body: unknown): Error {
  const parsed = errorSchema.safeParse(body);
  const detail = parsed.success ? parsed.data.message : `status ${status}`;
  if (status === 401) {
    return permanentFailure("Brevo rejected the API key. Check BREVO_API_KEY");
  }
  const message = `Brevo answered ${status}: ${detail}`;
  return status === 429 || status >= 500 ? transientFailure(message) : permanentFailure(message);
}
