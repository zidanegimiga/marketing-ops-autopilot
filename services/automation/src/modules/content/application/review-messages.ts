import type { TeamForm, TeamMessage } from "../../team-chat/application/team-chat.ts";
import type { ChannelBrief } from "../domain/channel-brief.ts";
import { channelBriefs } from "../domain/channel-briefs.ts";
import type { ContentDraft, ReviewDecision } from "../domain/content-draft.ts";
import type { ContentSource } from "../domain/content-source.ts";
import type { WithheldDraft } from "./draft-channel.ts";

export const repurposeContentWorkflow = "repurpose-content";
export const reviewContentDraftWorkflow = "review-content-draft";

export const contentActionIds = {
  approve: "approve-draft",
  edit: "edit-draft",
  reject: "reject-draft",
} as const;

export const editDraftFormId = "edit-draft";

// One review per draft: a second press, or Reject after Approve, finds the
// first run instead of deciding again.
export const reviewTriggerKey = (draftId: string) => `review:${draftId}`;

export type DraftForMessage = Pick<ContentDraft, "id" | "channel" | "position" | "title" | "body">;

// The message that opens the thread: what was drafted from, and what was
// withheld and why, so a weak model shows up as missing drafts.
export function reviewRequestMessage(
  source: ContentSource,
  topic: string | null,
  drafted: number,
  withheld: readonly WithheldDraft[],
): TeamMessage {
  const headline =
    drafted === 0
      ? `No drafts from "${source.title}"`
      : `${drafted} ${drafted === 1 ? "draft" : "drafts"} to review from "${source.title}"`;
  return {
    summary: headline,
    headline,
    fields: [
      { label: "Source", value: source.kind === "blog_post" ? "Blog post" : "Transcript" },
      { label: "Topic", value: topic ?? "Not known" },
    ],
    sections: [
      ...(drafted === 0
        ? []
        : [{ text: "Each draft is in this thread. Approve, edit or reject it there." }]),
      ...withheld.map((draft) => ({
        title: `${describeWithheld(draft)} withheld`,
        text: draft.problems.map((problem) => `- ${problem}`).join("\n"),
      })),
    ],
    links: source.url === undefined ? [] : [{ label: "Read the post", url: source.url }],
  };
}

export function draftMessage(draft: DraftForMessage): TeamMessage {
  const brief = channelBriefs[draft.channel];
  const name = pieceName(brief, draft.position);
  return {
    summary: `${name}: ${draft.title}`,
    headline: name,
    fields: [{ label: brief.titleLabel, value: draft.title }],
    sections: [{ text: draft.body, quoted: true }],
    links: [],
    actions: [
      {
        kind: "button",
        actionId: contentActionIds.approve,
        label: "Approve",
        value: draft.id,
        style: "primary",
      },
      { kind: "button", actionId: contentActionIds.edit, label: "Edit", value: draft.id },
      {
        kind: "button",
        actionId: contentActionIds.reject,
        label: "Reject",
        value: draft.id,
        style: "danger",
      },
    ],
  };
}

export function editDraftForm(draft: DraftForMessage): TeamForm {
  const brief = channelBriefs[draft.channel];
  return {
    formId: editDraftFormId,
    title: `Edit the ${brief.label.toLowerCase()}`,
    submitLabel: "Approve",
    privateValue: draft.id,
    inputs: [
      {
        inputId: "title",
        label: brief.titleLabel,
        initialValue: draft.title,
        multiline: false,
      },
      { inputId: "body", label: "Text", initialValue: draft.body, multiline: true },
    ],
  };
}

export interface ReviewOutcome {
  readonly decision: ReviewDecision;
  readonly reviewedBy: string;
  readonly edited: boolean;
  readonly title: string;
  readonly body: string;
  // When an approved post goes out, such as "Tuesday 8 December at 09:00".
  readonly goesOutOn?: string;
}

// The draft's message as it was, with the buttons replaced by the decision,
// and the approved text when the reviewer edited it.
export function draftMessageAfterReview(message: TeamMessage, review: ReviewOutcome): TeamMessage {
  if (review.decision === "rejected") {
    return {
      ...message,
      actions: [],
      sections: [...message.sections, { text: `Rejected by ${review.reviewedBy}.` }],
    };
  }
  return {
    ...message,
    actions: [],
    sections: [
      ...message.sections,
      review.edited
        ? {
            title: `Approved by ${review.reviewedBy}, after editing`,
            text: `${review.title}\n\n${review.body}`,
            quoted: true,
          }
        : { text: `Approved by ${review.reviewedBy}.` },
      ...(review.goesOutOn === undefined ? [] : [{ text: `Goes out on ${review.goesOutOn}.` }]),
    ],
  };
}

function pieceName(brief: ChannelBrief, position: number): string {
  return brief.pieces === 1 ? brief.label : `${brief.label} ${position} of ${brief.pieces}`;
}

function describeWithheld(draft: WithheldDraft): string {
  const brief = channelBriefs[draft.channel];
  if (draft.position === null) {
    return brief.pieces === 1 ? brief.label : `${brief.label}s`;
  }
  return pieceName(brief, draft.position);
}
