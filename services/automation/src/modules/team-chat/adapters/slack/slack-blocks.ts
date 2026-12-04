import type { TeamMessage } from "../../application/team-chat.ts";

// Slack limits from the Block Kit reference.
const headerLimit = 150;
const sectionTextLimit = 3000;
const fieldsPerSection = 10;

export function toSlackBlocks(message: TeamMessage): unknown[] {
  const blocks: unknown[] = [
    { type: "header", text: { type: "plain_text", text: truncate(message.headline, headerLimit) } },
  ];
  for (let start = 0; start < message.fields.length; start += fieldsPerSection) {
    blocks.push({
      type: "section",
      fields: message.fields.slice(start, start + fieldsPerSection).map(({ label, value }) => ({
        type: "mrkdwn",
        text: `*${escapeText(label)}*\n${escapeText(value)}`,
      })),
    });
  }
  for (const { title, text, quoted } of message.sections) {
    const body = quoted ? escapeText(text).replace(/^/gm, "> ") : escapeText(text);
    const content = title === undefined ? body : `*${escapeText(title)}*\n${body}`;
    blocks.push({
      type: "section",
      text: { type: "mrkdwn", text: truncate(content, sectionTextLimit) },
    });
  }
  if (message.links.length > 0) {
    blocks.push({
      type: "context",
      elements: [
        {
          type: "mrkdwn",
          text: message.links
            .map(({ label, url }) => `<${url}|${escapeText(label)}>`)
            .join("  |  "),
        },
      ],
    });
  }
  return blocks;
}

// Slack treats &, < and > as markup in message text.
export function escapeText(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function truncate(text: string, limit: number): string {
  return text.length <= limit ? text : `${text.slice(0, limit - 3)}...`;
}
