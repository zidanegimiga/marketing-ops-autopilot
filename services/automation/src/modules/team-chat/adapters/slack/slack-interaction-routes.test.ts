import Fastify, { type FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createFixedClock } from "../../../../shared/clock.ts";
import type {
  InteractionOutcome,
  TeamChatInteraction,
} from "../../application/team-chat-interactions.ts";
import { registerSlackInteractionRoutes } from "./slack-interaction-routes.ts";
import { signSlackRequest } from "./slack-request-signature.ts";

const secret = "test-slack-signing-secret";
const now = new Date("2026-12-07T15:00:00.000Z");

const buttonPress = {
  type: "block_actions",
  user: { id: "U0COLLINS", name: "collins.odhiambo" },
  trigger_id: "trigger-1",
  container: { channel_id: "C0LEADS", message_ts: "1765094400.000100" },
  actions: [{ action_id: "send-reply", value: "r1" }],
};

function formBody(payload: unknown): string {
  return new URLSearchParams({ payload: JSON.stringify(payload) }).toString();
}

function signed(body: string, signingSecret = secret) {
  const { timestamp, signature } = signSlackRequest(Buffer.from(body), signingSecret, now);
  return {
    method: "POST" as const,
    url: "/slack/interactions",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      "x-slack-request-timestamp": timestamp,
      "x-slack-signature": signature,
    },
    payload: body,
  };
}

describe("POST /slack/interactions", () => {
  let server: FastifyInstance;
  let received: TeamChatInteraction[];
  let outcome: InteractionOutcome;

  beforeEach(() => {
    received = [];
    outcome = { kind: "done" };
    server = Fastify();
    registerSlackInteractionRoutes(server, {
      signingSecret: secret,
      clock: createFixedClock(now),
      handle: async (interaction) => {
        received.push(interaction);
        return outcome;
      },
    });
  });

  afterEach(async () => {
    await server.close();
  });

  it("hands a signed button press to the handler and answers 200 with no body", async () => {
    const response = await server.inject(signed(formBody(buttonPress)));

    expect(response.statusCode).toBe(200);
    expect(response.body).toBe("");
    expect(received).toEqual([
      expect.objectContaining({ kind: "button", actionId: "send-reply", value: "r1" }),
    ]);
  });

  it("returns form errors in the shape Slack shows next to the inputs", async () => {
    outcome = { kind: "form_errors", errors: { body: "Write a message first" } };
    const submission = {
      type: "view_submission",
      user: { id: "U0COLLINS" },
      view: { callback_id: "edit-reply", private_metadata: "r1", state: { values: {} } },
    };

    const response = await server.inject(signed(formBody(submission)));

    expect(response.json()).toEqual({
      response_action: "errors",
      errors: { body: "Write a message first" },
    });
  });

  it("answers 200 without calling the handler for interactions it does not use", async () => {
    const response = await server.inject(signed(formBody({ type: "view_closed" })));

    expect(response.statusCode).toBe(200);
    expect(received).toEqual([]);
  });

  it("refuses a request signed with another secret", async () => {
    const response = await server.inject(signed(formBody(buttonPress), "another-secret"));

    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({ error: "signature_rejected", reason: "mismatch" });
    expect(received).toEqual([]);
  });

  it("refuses a request with no signature", async () => {
    const request = signed(formBody(buttonPress));
    const response = await server.inject({
      ...request,
      headers: { "content-type": "application/x-www-form-urlencoded" },
    });

    expect(response.statusCode).toBe(401);
  });

  it("refuses a body that is not form encoded, so nothing unsigned gets through", async () => {
    const response = await server.inject({
      ...signed(JSON.stringify(buttonPress)),
      headers: { "content-type": "application/json" },
    });

    expect(response.statusCode).toBe(415);
    expect(received).toEqual([]);
  });

  it("refuses a signed body whose payload is not JSON", async () => {
    const response = await server.inject(signed("payload=%7Bnot-json"));

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: "invalid_payload" });
  });
});
