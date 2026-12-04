import type { FastifyBaseLogger } from "fastify";
import type { TeamChat, TeamMessage } from "../../application/team-chat.ts";

// Writes messages to the service log as plain text. The default when no chat
// workspace is set up.
export function createLogTeamChat(logger: FastifyBaseLogger): TeamChat {
  let posted = 0;
  return {
    name: "log",
    async post(destination, message) {
      posted += 1;
      logger.info({ destination, message: renderAsText(message) }, message.summary);
      return { channel: destination, messageId: `log-${posted}` };
    },
  };
}

export function renderAsText(message: TeamMessage): string {
  return [
    message.headline,
    ...message.fields.map(({ label, value }) => `${label}: ${value}`),
    ...message.sections.flatMap(({ title, text, quoted }) => [
      "",
      ...(title === undefined ? [] : [title]),
      quoted ? text.replace(/^/gm, "> ") : text,
    ]),
    ...(message.links.length === 0 ? [] : [""]),
    ...message.links.map(({ label, url }) => `${label}: ${url}`),
  ].join("\n");
}
