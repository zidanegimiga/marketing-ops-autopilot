import type { TeamForm, TeamMessageAction } from "../../team-chat/application/team-chat.ts";
import type { LeadReply, ReplyChannel, ReplyRecipient } from "../domain/lead-reply.ts";

export const replyActionIds = {
  send: "send-reply",
  edit: "edit-reply",
  markSent: "mark-reply-sent",
} as const;

export const editReplyFormId = "edit-reply";

export const sendLeadReplyWorkflow = "send-lead-reply";
export const escalateLeadReplyWorkflow = "escalate-lead-reply";

// One run per reply: a second press, a retried callback or a second sweeper
// finds the first run instead of sending again.
export const sendTriggerKey = (replyId: string) => `send:${replyId}`;
export const escalateTriggerKey = (replyId: string) => `escalate:${replyId}`;

// Slack refuses longer button links.
const linkLimit = 3000;

export interface ReplyForActions {
  readonly id: string;
  readonly channel: ReplyChannel;
  readonly recipient: ReplyRecipient;
  readonly body: string;
}

// The buttons under a lead alert. An email can be sent from here; a text
// message goes out from the rep's phone, so the rep opens WhatsApp with the
// text filled in and then says it was sent.
export function replyActions(reply: ReplyForActions): TeamMessageAction[] {
  if (reply.channel === "email") {
    return [
      {
        kind: "button",
        actionId: replyActionIds.send,
        label: "Send",
        value: reply.id,
        style: "primary",
      },
      { kind: "button", actionId: replyActionIds.edit, label: "Edit", value: reply.id },
    ];
  }
  const whatsApp = whatsAppLink(reply.recipient.phone, reply.body);
  return [
    ...(whatsApp === null
      ? []
      : [{ kind: "link" as const, label: "Open in WhatsApp", url: whatsApp }]),
    { kind: "button", actionId: replyActionIds.markSent, label: "Mark as sent", value: reply.id },
  ];
}

export function whatsAppLink(phone: string | null, text: string): string | null {
  const digits = phone?.replace(/\D/g, "") ?? "";
  if (digits === "") {
    return null;
  }
  const withText = `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
  return withText.length <= linkLimit ? withText : `https://wa.me/${digits}`;
}

export function editReplyForm(reply: LeadReply): TeamForm {
  const to = reply.recipient.name ?? reply.recipient.email ?? "the lead";
  return {
    formId: editReplyFormId,
    title: "Edit the reply",
    submitLabel: "Send",
    privateValue: reply.id,
    inputs: [
      {
        inputId: "subject",
        label: `Subject (to ${to})`,
        initialValue: reply.subject ?? "",
        multiline: false,
      },
      { inputId: "body", label: "Message", initialValue: reply.body, multiline: true },
    ],
  };
}
