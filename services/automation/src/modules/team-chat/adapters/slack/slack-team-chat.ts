import { z } from "zod";
import { permanentFailure, transientFailure } from "../../../runs/domain/step-failure.ts";
import type { TeamChat, TeamChatDestination } from "../../application/team-chat.ts";
import { escapeText, toSlackBlocks } from "./slack-blocks.ts";

export interface SlackSettings {
  readonly botToken: string;
  readonly channels: Readonly<Record<TeamChatDestination, string>>;
  readonly timeoutMilliseconds: number;
}

const postMessageUrl = "https://slack.com/api/chat.postMessage";

const answerSchema = z.union([
  z.object({ ok: z.literal(true), channel: z.string(), ts: z.string() }),
  z.object({ ok: z.literal(false), error: z.string() }),
]);

// Slack error codes a later attempt can get past. Everything else, such as
// invalid_auth, missing_scope or channel_not_found, needs a person to fix.
const transientErrors = new Set([
  "ratelimited",
  "internal_error",
  "fatal_error",
  "service_unavailable",
  "request_timeout",
]);

const hints: Readonly<Record<string, string>> = {
  invalid_auth: "check SLACK_BOT_TOKEN",
  not_authed: "check SLACK_BOT_TOKEN",
  token_revoked: "check SLACK_BOT_TOKEN",
  missing_scope: "the Slack app needs the chat:write scope",
  channel_not_found: "check the channel id in the Slack settings",
  not_in_channel: "invite the Slack app to the channel",
};

export function createSlackTeamChat(
  settings: SlackSettings,
  fetchFunction: typeof fetch,
): TeamChat {
  return {
    name: "slack",
    async post(destination, message) {
      const response = await send(
        {
          channel: settings.channels[destination],
          text: escapeText(message.summary),
          blocks: toSlackBlocks(message),
          unfurl_links: false,
        },
        settings,
        fetchFunction,
      );
      if (response.status === 429 || response.status >= 500) {
        throw transientFailure(`Slack answered ${response.status}`);
      }
      const answer = answerSchema.safeParse(await response.json().catch(() => undefined));
      if (!answer.success) {
        throw permanentFailure(`Slack answered ${response.status} in an unexpected shape`);
      }
      if (!answer.data.ok) {
        const { error } = answer.data;
        const hint = hints[error];
        const description = `Slack refused the message: ${error}${hint === undefined ? "" : `, ${hint}`}`;
        throw transientErrors.has(error)
          ? transientFailure(description)
          : permanentFailure(description);
      }
      return { channel: answer.data.channel, messageId: answer.data.ts };
    },
  };
}

async function send(
  body: unknown,
  settings: SlackSettings,
  fetchFunction: typeof fetch,
): Promise<Response> {
  try {
    return await fetchFunction(postMessageUrl, {
      method: "POST",
      headers: {
        authorization: `Bearer ${settings.botToken}`,
        "content-type": "application/json; charset=utf-8",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(settings.timeoutMilliseconds),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "TimeoutError") {
      throw transientFailure(
        `Slack did not answer within ${settings.timeoutMilliseconds / 1000} seconds`,
        error,
      );
    }
    throw transientFailure("Slack is not reachable", error);
  }
}
