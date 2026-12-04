import { describe, expect, it } from "vitest";
import { StepFailure } from "../../../runs/domain/step-failure.ts";
import { createSlackTeamChat } from "./slack-team-chat.ts";

const settings = {
  botToken: "xoxb-test-token",
  channels: { leads: "C0LEADS" },
  timeoutMilliseconds: 15_000,
};

const message = {
  summary: "Hot lead for Collins Odhiambo",
  headline: "Hot lead",
  fields: [],
  sections: [],
  links: [],
};

function slackAnswering(status: number, body: unknown) {
  const calls: Array<{ url: string; headers: Record<string, string>; body: unknown }> = [];
  const fetchFunction = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({
      url: String(url),
      headers: init?.headers as Record<string, string>,
      body: JSON.parse(String(init?.body)),
    });
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
  return { chat: createSlackTeamChat(settings, fetchFunction), calls };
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

describe("Slack team chat", () => {
  it("posts to the channel for the destination and returns the message timestamp", async () => {
    const { chat, calls } = slackAnswering(200, {
      ok: true,
      channel: "C0LEADS",
      ts: "1764835200.000100",
    });

    const posted = await chat.post("leads", message);

    expect(posted).toEqual({ channel: "C0LEADS", messageId: "1764835200.000100" });
    expect(calls[0]).toMatchObject({
      url: "https://slack.com/api/chat.postMessage",
      headers: { authorization: "Bearer xoxb-test-token" },
      body: {
        channel: "C0LEADS",
        text: "Hot lead for Collins Odhiambo",
        blocks: [{ type: "header", text: { type: "plain_text", text: "Hot lead" } }],
        unfurl_links: false,
      },
    });
  });

  it.each([
    ["ratelimited", "transient"],
    ["service_unavailable", "transient"],
    ["invalid_auth", "permanent"],
    ["channel_not_found", "permanent"],
    ["invalid_blocks", "permanent"],
  ] as const)("treats the error %s as %s", async (error, kind) => {
    const { chat } = slackAnswering(200, { ok: false, error });

    expect(await failureOf(chat.post("leads", message))).toMatchObject({ kind });
  });

  it("says how to fix a channel the app has not joined", async () => {
    const { chat } = slackAnswering(200, { ok: false, error: "not_in_channel" });

    expect((await failureOf(chat.post("leads", message))).message).toBe(
      "Slack refused the message: not_in_channel, invite the Slack app to the channel",
    );
  });

  it("treats an HTTP 429 as transient", async () => {
    const { chat } = slackAnswering(429, {});

    expect(await failureOf(chat.post("leads", message))).toMatchObject({ kind: "transient" });
  });
});
