import { describe, expect, it, vi } from "vitest";
import { buildAutomationService } from "./composition-root.ts";
import { loadConfiguration } from "./configuration/load-configuration.ts";
import { createScriptedModelProvider } from "./modules/models/testing/scripted-model-provider.ts";
import { signSlackRequest } from "./modules/team-chat/adapters/slack/slack-request-signature.ts";
import {
  signedWebhookRequest,
  testSigningSecret,
} from "./modules/webhooks/testing/signed-webhook-request.ts";

const slackSigningSecret = "test-slack-signing-secret";

const enquiry = {
  name: "Achieng Otieno",
  email: null,
  phone: "0712 000 431",
  area: "South B",
  service: "storm_damage",
  propertyType: "residential",
  urgent: true,
};

// Answers every Slack method like Slack does and keeps what it was sent.
function createFakeSlack() {
  const calls: Array<{ method: string; body: Record<string, unknown> }> = [];
  const fakeFetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const method = String(url).replace("https://slack.com/api/", "");
    calls.push({ method, body: JSON.parse(String(init?.body)) });
    return Response.json({ ok: true, channel: "C0LEADS", ts: `1765094400.00010${calls.length}` });
  }) as typeof fetch;
  return { fetch: fakeFetch, calls };
}

function buildWithSlack(environment: Record<string, string> = {}) {
  const slack = createFakeSlack();
  const service = buildAutomationService(
    loadConfiguration({
      NODE_ENV: "test",
      LOG_LEVEL: "silent",
      RUN_STORE: "memory",
      WEBHOOK_SIGNING_SECRET: testSigningSecret,
      CONSOLE_API_TOKEN: "test-console-token-0123456789abcdef",
      TEAM_CHAT: "slack",
      SLACK_BOT_TOKEN: "xoxb-test-token",
      SLACK_LEADS_CHANNEL: "C0LEADS",
      SLACK_SIGNING_SECRET: slackSigningSecret,
      ...environment,
    }),
    {
      modelProvider: createScriptedModelProvider([
        JSON.stringify(enquiry),
        JSON.stringify({ subject: null, body: "Hello Achieng, Collins will call you today." }),
      ]),
      fetch: slack.fetch,
    },
  );
  return { service, slack };
}

function slackInteraction(payload: unknown) {
  const body = new URLSearchParams({ payload: JSON.stringify(payload) }).toString();
  const { timestamp, signature } = signSlackRequest(
    Buffer.from(body),
    slackSigningSecret,
    new Date(),
  );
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

describe("reply actions in the assembled service", () => {
  it("posts the alert with buttons, and Mark as sent replaces them", async () => {
    const { service, slack } = buildWithSlack();

    const lead = await service.inject(
      signedWebhookRequest({
        workflow: "lead-follow-up",
        eventId: "form-submission-9",
        body: JSON.stringify({ source: "website_form", message: "Storm damage in South B" }),
        signedAt: new Date(),
      }),
    );
    const { runId } = lead.json<{ runId: string }>();
    await vi.waitFor(() => expect(slack.calls).toHaveLength(1));
    const [alert] = slack.calls;
    expect(alert?.method).toBe("chat.postMessage");
    expect(JSON.stringify(alert?.body.blocks)).toContain('"action_id":"mark-reply-sent"');

    const press = await service.inject(
      slackInteraction({
        type: "block_actions",
        user: { id: "U0COLLINS", name: "collins" },
        trigger_id: "trigger-1",
        container: { channel_id: "C0LEADS", message_ts: "1765094400.000101" },
        actions: [{ action_id: "mark-reply-sent", value: runId }],
      }),
    );
    await vi.waitFor(() => expect(slack.calls).toHaveLength(2));
    await service.close();

    expect(press.statusCode).toBe(200);
    const update = slack.calls[1];
    expect(update?.method).toBe("chat.update");
    expect(update?.body).toMatchObject({ channel: "C0LEADS", ts: "1765094400.000101" });
    expect(JSON.stringify(update?.body.blocks)).toContain("Sent from a phone by collins.");
    expect(JSON.stringify(update?.body.blocks)).not.toContain("mark-reply-sent");
  });

  it("refuses an interaction that Slack did not sign", async () => {
    const { service } = buildWithSlack();

    const response = await service.inject({
      ...slackInteraction({ type: "block_actions" }),
      headers: { "content-type": "application/x-www-form-urlencoded" },
    });
    await service.close();

    expect(response.statusCode).toBe(401);
  });

  it("has no interactions route when no chat workspace is set up", async () => {
    const { service } = buildWithSlack({ TEAM_CHAT: "log" });

    const response = await service.inject(slackInteraction({ type: "block_actions" }));
    await service.close();

    expect(response.statusCode).toBe(404);
  });
});
