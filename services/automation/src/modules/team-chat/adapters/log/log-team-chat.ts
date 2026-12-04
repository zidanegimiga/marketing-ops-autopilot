import type { FastifyBaseLogger } from "fastify";
import type { TeamChat, TeamMessage } from "../../application/team-chat.ts";

// Writes messages to the service log as plain text. The default when no chat
// workspace is set up, so nobody can press its buttons or open its forms.
export function createLogTeamChat(logger: FastifyBaseLogger): TeamChat {
  let posted = 0;
  return {
    name: "log",
    async post(destination, message) {
      posted += 1;
      logger.info({ destination, message: renderAsText(message) }, message.summary);
      return { channel: destination, messageId: `log-${posted}` };
    },
    async reply(thread, message) {
      posted += 1;
      logger.info(
        { channel: thread.channel, thread: thread.messageId, message: renderAsText(message) },
        message.summary,
      );
      return { channel: thread.channel, messageId: `log-${posted}` };
    },
    async update(earlier, message) {
      logger.info(
        { channel: earlier.channel, updates: earlier.messageId, message: renderAsText(message) },
        message.summary,
      );
    },
    async openForm(_trigger, form) {
      logger.info({ form: form.formId }, "the log chat cannot open forms");
    },
  };
}

export function renderAsText(message: TeamMessage): string {
  const mentions = message.mentions ?? [];
  const actions = message.actions ?? [];
  return [
    message.headline,
    ...(mentions.length === 0 ? [] : [`For: ${mentions.map(({ name }) => name).join(", ")}`]),
    ...message.fields.map(({ label, value }) => `${label}: ${value}`),
    ...message.sections.flatMap(({ title, text, quoted }) => [
      "",
      ...(title === undefined ? [] : [title]),
      quoted ? text.replace(/^/gm, "> ") : text,
    ]),
    ...(message.links.length === 0 ? [] : [""]),
    ...message.links.map(({ label, url }) => `${label}: ${url}`),
    ...(actions.length === 0 ? [] : ["", actions.map(({ label }) => `[${label}]`).join(" ")]),
  ].join("\n");
}
