import { expect, it, vi } from "vitest";
import { createRunStore } from "./composition/run-store-registry.ts";
import { buildAutomationService } from "./composition-root.ts";
import { loadConfiguration } from "./configuration/load-configuration.ts";
import { plainBody, sampleSource } from "./modules/content/testing/sample-content.ts";
import { createHashingEmbedder } from "./modules/models/adapters/hashing/hashing-embedder.ts";
import { createScriptedModelProvider } from "./modules/models/testing/scripted-model-provider.ts";
import { signSlackRequest } from "./modules/team-chat/adapters/slack/slack-request-signature.ts";
import {
  signedWebhookRequest,
  testSigningSecret,
} from "./modules/webhooks/testing/signed-webhook-request.ts";

const slackSigningSecret = "test-slack-signing-secret";

const titles = ["Gutter sizes", "How we fit them"];

const pieces = (...bodies: string[]) =>
  JSON.stringify({
    pieces: bodies.map((body, index) => ({ title: titles[index] ?? "Gutters", body })),
  });

function createFakeSlack() {
  const calls: Array<{ method: string; body: Record<string, unknown> }> = [];
  const fakeFetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const method = String(url).replace("https://slack.com/api/", "");
    calls.push({ method, body: JSON.parse(String(init?.body)) });
    return Response.json({
      ok: true,
      channel: "C0MARKETING",
      ts: `1765094400.00020${calls.length}`,
    });
  }) as typeof fetch;
  return { fetch: fakeFetch, calls };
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

it("drafts from a blog post, posts the drafts for review, and files and schedules an approved one", async () => {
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
    SLACK_MARKETING_CHANNEL: "C0MARKETING",
    SLACK_SIGNING_SECRET: slackSigningSecret,
  });
  const runStore = createRunStore(configuration.runStore, { logger: undefined as never });
  const embedder = createHashingEmbedder();
  const service = buildAutomationService(configuration, {
    runStore,
    embedder,
    fetch: slack.fetch,
    modelProvider: createScriptedModelProvider([
      pieces(plainBody(80), plainBody(90, "Most homes need 125 mm gutters.")),
      pieces(plainBody(120)),
      pieces(plainBody(100)),
    ]),
  });

  const accepted = await service.inject(
    signedWebhookRequest({
      workflow: "repurpose-content",
      eventId: "blog-post-gutter-sizing",
      body: JSON.stringify(sampleSource),
      signedAt: new Date(),
    }),
  );
  const { runId } = accepted.json<{ runId: string }>();
  await vi.waitFor(() => expect(slack.calls).toHaveLength(5));

  expect(accepted.statusCode).toBe(202);
  const [request, ...drafts] = slack.calls;
  expect(request?.body).toMatchObject({ channel: "C0MARKETING" });
  expect(request?.body.thread_ts).toBeUndefined();
  expect(drafts.map(({ body }) => body.thread_ts)).toEqual(Array(4).fill("1765094400.000201"));
  expect(JSON.stringify(drafts[0]?.body.blocks)).toContain('"action_id":"approve-draft"');

  const draftId = `${runId}-linkedin-2`;
  const press = await service.inject(
    slackInteraction({
      type: "block_actions",
      user: { id: "U0WANJIRU", name: "wanjiru" },
      trigger_id: "trigger-1",
      container: { channel_id: "C0MARKETING", message_ts: "1765094400.000203" },
      actions: [{ action_id: "approve-draft", value: draftId }],
    }),
  );
  await vi.waitFor(() => expect(slack.calls).toHaveLength(6));
  await service.close();

  expect(press.statusCode).toBe(200);
  expect(slack.calls[5]).toMatchObject({
    method: "chat.update",
    body: { channel: "C0MARKETING", ts: "1765094400.000203" },
  });
  expect(JSON.stringify(slack.calls[5]?.body.blocks)).toContain("Approved by wanjiru.");
  expect(JSON.stringify(slack.calls[5]?.body.blocks)).toContain("Goes out on");
  expect(await runStore.contentDrafts.find(draftId)).toMatchObject({
    status: "approved",
    publishAt: expect.any(Date),
    scheduledPost: { scheduler: "log", postId: `log:${draftId}` },
  });
  const [match] = await runStore.knowledge.search(
    (await embedder.embed(["Most homes need 125 mm gutters."], "query"))[0] ?? [],
    { embeddingModel: embedder.model, kinds: ["approved_post"], limit: 1 },
  );
  expect(match?.document).toMatchObject({
    id: draftId,
    metadata: { channel: "linkedin", topic: "gutters" },
  });
});
