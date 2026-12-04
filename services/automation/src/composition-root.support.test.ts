import { expect, it, vi } from "vitest";
import { createRunStore } from "./composition/run-store-registry.ts";
import { buildAutomationService } from "./composition-root.ts";
import { loadConfiguration } from "./configuration/load-configuration.ts";
import { createHashingEmbedder } from "./modules/models/adapters/hashing/hashing-embedder.ts";
import { createScriptedModelProvider } from "./modules/models/testing/scripted-model-provider.ts";
import { replyText, sampleEmail, sampleReview } from "./modules/support/testing/sample-feedback.ts";
import { signSlackRequest } from "./modules/team-chat/adapters/slack/slack-request-signature.ts";
import {
  signedWebhookRequest,
  testSigningSecret,
} from "./modules/webhooks/testing/signed-webhook-request.ts";

function createFakeSlack() {
  const calls: Array<{ method: string; body: Record<string, unknown> }> = [];
  const fakeFetch = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({
      method: String(url).replace("https://slack.com/api/", ""),
      body: JSON.parse(String(init?.body)),
    });
    return Response.json({ ok: true, channel: "C0SUPPORT", ts: "1765094400.000300" });
  }) as typeof fetch;
  return { fetch: fakeFetch, calls };
}

const slackSigningSecret = "test-slack-signing-secret";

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

function startService(modelAnswers: string[]) {
  const slack = createFakeSlack();
  const configuration = loadConfiguration({
    NODE_ENV: "test",
    LOG_LEVEL: "silent",
    RUN_STORE: "memory",
    WEBHOOK_SIGNING_SECRET: testSigningSecret,
    CONSOLE_API_TOKEN: "test-console-token-0123456789abcdef",
    TEAM_CHAT: "slack",
    SLACK_BOT_TOKEN: "xoxb-test-token",
    SLACK_LEADS_CHANNEL: "C0LEADS",
    SLACK_SUPPORT_CHANNEL: "C0SUPPORT",
    SLACK_SIGNING_SECRET: slackSigningSecret,
  });
  const runStore = createRunStore(configuration.runStore, { logger: undefined as never });
  const service = buildAutomationService(configuration, {
    runStore,
    embedder: createHashingEmbedder(),
    fetch: slack.fetch,
    modelProvider: createScriptedModelProvider(modelAnswers),
  });
  return { slack, runStore, service };
}

const reading = (sentiment: string, topic: string) =>
  JSON.stringify({ sentiment, topic, urgent: false, summary: "Something to answer." });

it("triages a negative review and posts it with a drafted reply to the support channel", async () => {
  const { slack, runStore, service } = startService([
    reading("negative", "leak_after_work"),
    JSON.stringify({ body: replyText(60), sources: [] }),
  ]);

  const accepted = await service.inject(
    signedWebhookRequest({
      workflow: "triage-feedback",
      eventId: "google-review-41",
      body: JSON.stringify(sampleReview),
      signedAt: new Date(),
    }),
  );
  const { runId } = accepted.json<{ runId: string }>();
  await vi.waitFor(async () => expect((await runStore.feedback.find(runId))?.alert).not.toBeNull());
  await service.close();

  expect(accepted.statusCode).toBe(202);
  expect(slack.calls).toHaveLength(1);
  expect(slack.calls[0]).toMatchObject({
    method: "chat.postMessage",
    body: { channel: "C0SUPPORT" },
  });
  expect(JSON.stringify(slack.calls[0]?.body.blocks)).toContain("Drafted public reply");
  expect(await runStore.feedback.find(runId)).toMatchObject({
    classification: { sentiment: "negative", topic: "leak_after_work" },
    reply: { status: "drafted", sources: [] },
  });
});

it("emails the drafted reply when Send is pressed, and records the first response", async () => {
  const { slack, runStore, service } = startService([
    reading("neutral", "pricing"),
    JSON.stringify({ body: replyText(60), sources: [] }),
  ]);
  const accepted = await service.inject(
    signedWebhookRequest({
      workflow: "triage-feedback",
      eventId: "email-invoice-question",
      body: JSON.stringify(sampleEmail),
      signedAt: new Date(),
    }),
  );
  const { runId } = accepted.json<{ runId: string }>();
  await vi.waitFor(async () => expect((await runStore.feedback.find(runId))?.alert).not.toBeNull());
  expect(JSON.stringify(slack.calls[0]?.body.blocks)).toContain(
    '"action_id":"send-feedback-reply"',
  );

  const press = await service.inject(
    slackInteraction({
      type: "block_actions",
      user: { id: "U0WANJIRU", name: "wanjiru" },
      trigger_id: "trigger-1",
      container: { channel_id: "C0SUPPORT", message_ts: "1765094400.000300" },
      actions: [{ action_id: "send-feedback-reply", value: runId }],
    }),
  );
  await vi.waitFor(() => expect(slack.calls).toHaveLength(2));
  await service.close();

  expect(press.statusCode).toBe(200);
  expect(slack.calls[1]).toMatchObject({
    method: "chat.update",
    body: { channel: "C0SUPPORT", ts: "1765094400.000300" },
  });
  expect(JSON.stringify(slack.calls[1]?.body.blocks)).toContain("Emailed by wanjiru");
  expect((await runStore.feedback.find(runId))?.response).toMatchObject({
    kind: "emailed",
    respondedBy: "wanjiru",
    subject: "Re: Invoice question",
  });
});
