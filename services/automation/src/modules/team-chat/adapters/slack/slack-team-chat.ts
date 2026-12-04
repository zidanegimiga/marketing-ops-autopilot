import { z } from "zod";
import { permanentFailure, transientFailure } from "../../../runs/domain/step-failure.ts";
import type { TeamChat, TeamChatDestination, TeamMessage } from "../../application/team-chat.ts";
import { escapeText, type SlackUserIds, toSlackBlocks, toSlackModal } from "./slack-blocks.ts";

export interface SlackSettings {
  readonly botToken: string;
  readonly channels: Readonly<Record<TeamChatDestination, string>>;
  readonly userIds: SlackUserIds;
  readonly timeoutMilliseconds: number;
}

const apiUrl = "https://slack.com/api";

const answerSchema = z.union([
  z.object({ ok: z.literal(true), channel: z.string().optional(), ts: z.string().optional() }),
  z.object({ ok: z.literal(false), error: z.string() }),
]);

const postedSchema = z.object({ channel: z.string(), ts: z.string() });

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
  message_not_found: "the message was deleted from Slack",
  expired_trigger_id: "the button press is more than three seconds old",
};

export function createSlackTeamChat(
  settings: SlackSettings,
  fetchFunction: typeof fetch,
): TeamChat {
  const call = (method: string, body: unknown) => callSlack(method, body, settings, fetchFunction);
  const content = (message: TeamMessage) => ({
    text: escapeText(message.summary),
    blocks: toSlackBlocks(message, settings.userIds),
  });
  const posted = (answer: unknown) => {
    const { channel, ts } = postedSchema.parse(answer);
    return { channel, messageId: ts };
  };

  return {
    name: "slack",
    async post(destination, message) {
      return posted(
        await call("chat.postMessage", {
          channel: settings.channels[destination],
          ...content(message),
          unfurl_links: false,
        }),
      );
    },
    async reply(thread, message) {
      return posted(
        await call("chat.postMessage", {
          channel: thread.channel,
          thread_ts: thread.messageId,
          ...content(message),
          unfurl_links: false,
        }),
      );
    },
    async update(earlier, message) {
      await call("chat.update", {
        channel: earlier.channel,
        ts: earlier.messageId,
        ...content(message),
      });
    },
    async openForm(trigger, form) {
      await call("views.open", { trigger_id: trigger, view: toSlackModal(form) });
    },
  };
}

async function callSlack(
  method: string,
  body: unknown,
  settings: SlackSettings,
  fetchFunction: typeof fetch,
): Promise<unknown> {
  const response = await send(`${apiUrl}/${method}`, body, settings, fetchFunction);
  if (response.status === 429 || response.status >= 500) {
    throw transientFailure(`Slack answered ${response.status}`);
  }
  const json: unknown = await response.json().catch(() => undefined);
  const answer = answerSchema.safeParse(json);
  if (!answer.success) {
    throw permanentFailure(`Slack answered ${response.status} in an unexpected shape`);
  }
  if (!answer.data.ok) {
    const { error } = answer.data;
    const hint = hints[error];
    const description = `Slack refused ${method}: ${error}${hint === undefined ? "" : `, ${hint}`}`;
    throw transientErrors.has(error)
      ? transientFailure(description)
      : permanentFailure(description);
  }
  return json;
}

async function send(
  url: string,
  body: unknown,
  settings: SlackSettings,
  fetchFunction: typeof fetch,
): Promise<Response> {
  try {
    return await fetchFunction(url, {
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
