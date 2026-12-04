import type { KnowledgeKind } from "../../knowledge/domain/knowledge-document.ts";
import type { TeamMessage } from "../../team-chat/application/team-chat.ts";
import type { Classification, FeedbackItem } from "./feedback.ts";

export interface CitedSource {
  readonly id: string;
  readonly kind: KnowledgeKind;
  readonly title: string;
}

export type StoredReply =
  | {
      readonly status: "drafted";
      readonly body: string;
      readonly sources: readonly CitedSource[];
    }
  | { readonly status: "withheld"; readonly problems: readonly string[] }
  // Praise and other items nobody needs to answer.
  | { readonly status: "not_needed" };

// Where a negative item was posted for the team, and what the message said.
export interface FeedbackAlert {
  readonly channel: string;
  readonly messageId: string;
  readonly content: TeamMessage;
}

// The first answer to the customer: an email sent from Slack, or a reply
// posted by hand, such as on the review site, and marked as done.
export interface FeedbackResponse {
  readonly kind: "emailed" | "marked_replied";
  readonly respondedBy: string;
  readonly respondedAt: Date;
  // The text as sent, when it is known.
  readonly subject: string | null;
  readonly body: string | null;
}

export interface FeedbackRecord {
  // The triage run's id: a retried step writes the same row.
  readonly id: string;
  // receivedAt is kept in UTC, such as 2026-12-07T08:00:00.000Z.
  readonly item: FeedbackItem;
  readonly classification: Classification;
  readonly corrections: readonly string[];
  readonly reply: StoredReply;
  readonly customerContactId: string | null;
  readonly alert: FeedbackAlert | null;
  readonly response: FeedbackResponse | null;
  readonly createdAt: Date;
}

export type NewFeedbackRecord = Omit<FeedbackRecord, "alert" | "response">;

// Minutes from the item arriving to its first response, the measure for
// negative items. Null until someone responds.
export function minutesToFirstResponse(
  receivedAt: string,
  response: Pick<FeedbackResponse, "respondedAt"> | null,
): number | null {
  if (response === null) {
    return null;
  }
  return Math.max(
    0,
    Math.round((response.respondedAt.getTime() - Date.parse(receivedAt)) / 60_000),
  );
}
