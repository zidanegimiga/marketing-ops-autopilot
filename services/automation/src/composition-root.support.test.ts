import { expect, it, vi } from "vitest";
import { createRunStore } from "./composition/run-store-registry.ts";
import { buildAutomationService } from "./composition-root.ts";
import { loadConfiguration } from "./configuration/load-configuration.ts";
import { createHashingEmbedder } from "./modules/models/adapters/hashing/hashing-embedder.ts";
import { createScriptedModelProvider } from "./modules/models/testing/scripted-model-provider.ts";
import { replyText, sampleReview } from "./modules/support/testing/sample-feedback.ts";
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

it("triages a negative review and posts it with a drafted reply to the support channel", async () => {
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
    SLACK_SIGNING_SECRET: "test-slack-signing-secret",
  });
  const runStore = createRunStore(configuration.runStore, { logger: undefined as never });
  const service = buildAutomationService(configuration, {
    runStore,
    embedder: createHashingEmbedder(),
    fetch: slack.fetch,
    modelProvider: createScriptedModelProvider([
      JSON.stringify({
        sentiment: "negative",
        topic: "leak_after_work",
        urgent: false,
        summary: "Ceiling wet again two months after a repair.",
      }),
      JSON.stringify({ body: replyText(60), sources: [] }),
    ]),
  });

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
