import type {
  TeamForm,
  TeamMember,
  TeamMessage,
  TeamMessageAction,
} from "../../application/team-chat.ts";

// Slack limits from the Block Kit reference.
const headerLimit = 150;
const sectionTextLimit = 3000;
const fieldsPerSection = 10;
const buttonTextLimit = 75;
const modalTitleLimit = 24;

// Slack user ids by team member id, from SLACK_USER_IDS.
export type SlackUserIds = Readonly<Record<string, string>>;

export function toSlackBlocks(message: TeamMessage, userIds: SlackUserIds = {}): unknown[] {
  const blocks: unknown[] = [
    { type: "header", text: { type: "plain_text", text: truncate(message.headline, headerLimit) } },
  ];
  const mentions = message.mentions ?? [];
  if (mentions.length > 0) {
    blocks.push({
      type: "section",
      text: { type: "mrkdwn", text: mentions.map((member) => mention(member, userIds)).join(" ") },
    });
  }
  for (let start = 0; start < message.fields.length; start += fieldsPerSection) {
    blocks.push({
      type: "section",
      fields: message.fields.slice(start, start + fieldsPerSection).map(({ label, value }) => ({
        type: "mrkdwn",
        text: `*${escapeText(label)}*\n${escapeText(value)}`,
      })),
    });
  }
  for (const { title, text, quoted, preformatted } of message.sections) {
    const body = preformatted
      ? `\`\`\`\n${escapeText(text)}\n\`\`\``
      : quoted
        ? escapeText(text).replace(/^/gm, "> ")
        : escapeText(text);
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
  const actions = message.actions ?? [];
  if (actions.length > 0) {
    blocks.push({ type: "actions", elements: actions.map(toButton) });
  }
  return blocks;
}

// A mention notifies the person when their Slack id is known; otherwise the
// name is shown in bold.
export function mention(member: TeamMember, userIds: SlackUserIds): string {
  const userId = userIds[member.id];
  return userId === undefined ? `*${escapeText(member.name)}*` : `<@${userId}>`;
}

function toButton(action: TeamMessageAction, index: number): unknown {
  const text = { type: "plain_text", text: truncate(action.label, buttonTextLimit) };
  if (action.kind === "link") {
    // Slack still calls back when a link button is pressed; the handler
    // ignores this action id.
    return { type: "button", action_id: `link-${index}`, text, url: action.url };
  }
  return {
    type: "button",
    action_id: action.actionId,
    text,
    value: action.value,
    ...(action.style === undefined ? {} : { style: action.style }),
  };
}

export function toSlackModal(form: TeamForm): unknown {
  return {
    type: "modal",
    callback_id: form.formId,
    private_metadata: form.privateValue,
    title: { type: "plain_text", text: truncate(form.title, modalTitleLimit) },
    submit: { type: "plain_text", text: truncate(form.submitLabel, modalTitleLimit) },
    close: { type: "plain_text", text: "Cancel" },
    blocks: form.inputs.map(({ inputId, label, initialValue, multiline }) => ({
      type: "input",
      block_id: inputId,
      label: { type: "plain_text", text: label },
      element: {
        type: "plain_text_input",
        action_id: inputId,
        multiline,
        initial_value: initialValue,
      },
    })),
  };
}

// Slack treats &, < and > as markup in message text.
export function escapeText(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function truncate(text: string, limit: number): string {
  return text.length <= limit ? text : `${text.slice(0, limit - 3)}...`;
}
