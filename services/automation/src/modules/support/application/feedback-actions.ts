import type { TeamForm, TeamMessageAction } from "../../team-chat/application/team-chat.ts";
import type { FeedbackItem } from "../domain/feedback.ts";
import type { StoredReply } from "../domain/feedback-record.ts";

export const respondToFeedbackWorkflow = "respond-to-feedback";

export const feedbackActionIds = {
  send: "send-feedback-reply",
  edit: "edit-feedback-reply",
  markReplied: "mark-feedback-replied",
} as const;

export const feedbackReplyFormId = "edit-feedback-reply";

// One response per item: a second press, or Mark as replied after Send,
// finds the first run instead of answering again.
export const respondTriggerKey = (feedbackId: string) => `respond:${feedbackId}`;

export interface FeedbackForActions {
  readonly id: string;
  readonly item: FeedbackItem;
  readonly reply: StoredReply;
}

// The buttons under a feedback alert. An email with an address can be
// answered from Slack: sent as drafted, or edited first, or written from
// scratch when the draft was withheld. A review is answered on the review
// site, so the team marks it as replied once they have.
export function feedbackActions({ id, item, reply }: FeedbackForActions): TeamMessageAction[] {
  const markReplied: TeamMessageAction = {
    kind: "button",
    actionId: feedbackActionIds.markReplied,
    label: "Mark as replied",
    value: id,
  };
  if (item.kind !== "support_email" || item.customer.email === undefined) {
    return [markReplied];
  }
  if (reply.status !== "drafted") {
    return [
      {
        kind: "button",
        actionId: feedbackActionIds.edit,
        label: "Write reply",
        value: id,
        style: "primary",
      },
      markReplied,
    ];
  }
  return [
    {
      kind: "button",
      actionId: feedbackActionIds.send,
      label: "Send",
      value: id,
      style: "primary",
    },
    { kind: "button", actionId: feedbackActionIds.edit, label: "Edit", value: id },
    markReplied,
  ];
}

export function replySubject(item: FeedbackItem): string {
  return item.subject === undefined
    ? "Your message to Halden Roofing & Exteriors"
    : `Re: ${item.subject.replace(/^re:\s*/i, "")}`;
}

export function feedbackReplyForm({ id, item, reply }: FeedbackForActions): TeamForm {
  const to = item.customer.name ?? item.customer.email ?? "the customer";
  return {
    formId: feedbackReplyFormId,
    title: "Reply by email",
    submitLabel: "Send",
    privateValue: id,
    inputs: [
      {
        inputId: "subject",
        label: `Subject (to ${to})`,
        initialValue: replySubject(item),
        multiline: false,
      },
      {
        inputId: "body",
        label: "Message",
        initialValue: reply.status === "drafted" ? reply.body : "",
        multiline: true,
      },
    ],
  };
}
