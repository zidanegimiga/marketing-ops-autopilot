import type { FastifyBaseLogger } from "fastify";
import { describe, expect, it } from "vitest";
import { createLogEmailSender } from "./log-email-sender.ts";

describe("log email sender", () => {
  it("logs the email and returns an id made from its key", async () => {
    const entries: unknown[] = [];
    const logger = {
      info: (entry: unknown) => entries.push(entry),
    } as unknown as FastifyBaseLogger;

    const sent = await createLogEmailSender(logger).send({
      to: { email: "brian.mwangi@example.com", name: "Brian Mwangi" },
      fromName: "Njeri Wambugu at Halden Roofing",
      subject: "Your roof in Kilimani",
      text: "Hello Brian",
      idempotencyKey: "run-2:send-email",
    });

    expect(sent).toEqual({ messageId: "log:run-2:send-email" });
    expect(entries).toEqual([
      {
        to: "brian.mwangi@example.com",
        fromName: "Njeri Wambugu at Halden Roofing",
        subject: "Your roof in Kilimani",
        text: "Hello Brian",
      },
    ]);
  });
});
