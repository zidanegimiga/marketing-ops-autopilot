import { describe, expect, it } from "vitest";
import { StepFailure } from "../../../runs/domain/step-failure.ts";
import { createBrevoEmailSender } from "./brevo-email-sender.ts";

const settings = {
  apiKey: "test-brevo-key",
  fromAddress: "hello@halden-roofing.example",
  timeoutMilliseconds: 15_000,
};

const email = {
  to: { email: "brian.mwangi@example.com", name: "Brian Mwangi" },
  fromName: "Njeri Wambugu at Halden Roofing",
  subject: "Your roof in Kilimani",
  text: "Hello Brian",
  idempotencyKey: "run-2:send-email",
};

function brevoAnswering(status: number, body: unknown) {
  const calls: Array<{ url: string; headers: Record<string, string>; body: unknown }> = [];
  const fetchFunction = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({
      url: String(url),
      headers: init?.headers as Record<string, string>,
      body: JSON.parse(String(init?.body)),
    });
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
  return { sender: createBrevoEmailSender(settings, fetchFunction), calls };
}

async function failureOf(promise: Promise<unknown>): Promise<StepFailure> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof StepFailure) {
      return error;
    }
    throw error;
  }
  throw new Error("Expected a StepFailure");
}

describe("Brevo email sender", () => {
  it("sends a plain text email from the configured address in the rep's name", async () => {
    const { sender, calls } = brevoAnswering(201, {
      messageId: "<202612070830.123@smtp-relay.mailin.fr>",
    });

    const sent = await sender.send(email);

    expect(sent).toEqual({ messageId: "<202612070830.123@smtp-relay.mailin.fr>" });
    expect(calls).toEqual([
      {
        url: "https://api.brevo.com/v3/smtp/email",
        headers: expect.objectContaining({ "api-key": "test-brevo-key" }),
        body: {
          sender: {
            email: "hello@halden-roofing.example",
            name: "Njeri Wambugu at Halden Roofing",
          },
          to: [{ email: "brian.mwangi@example.com", name: "Brian Mwangi" }],
          subject: "Your roof in Kilimani",
          textContent: "Hello Brian",
          headers: { "X-Autopilot-Key": "run-2:send-email" },
        },
      },
    ]);
  });

  it("leaves out the recipient's name when it is not known", async () => {
    const { sender, calls } = brevoAnswering(201, { messageId: "m" });

    await sender.send({ ...email, to: { email: "brian.mwangi@example.com", name: null } });

    expect(calls[0]?.body).toMatchObject({ to: [{ email: "brian.mwangi@example.com" }] });
  });

  it.each([
    [429, "transient"],
    [500, "transient"],
    [400, "permanent"],
  ] as const)("treats status %i as %s", async (status, kind) => {
    const { sender } = brevoAnswering(status, {
      code: "invalid_parameter",
      message: "sender not valid",
    });

    expect(await failureOf(sender.send(email))).toMatchObject({
      kind,
      message: `Brevo answered ${status}: sender not valid`,
    });
  });

  it("names the setting to check when the key is rejected, without repeating it", async () => {
    const { sender } = brevoAnswering(401, { code: "unauthorized", message: "Key not found" });

    const failure = await failureOf(sender.send(email));

    expect(failure.message).toBe("Brevo rejected the API key. Check BREVO_API_KEY");
    expect(failure.kind).toBe("permanent");
  });
});
