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
  readonly createdAt: Date;
}

export type NewFeedbackRecord = Omit<FeedbackRecord, "alert">;
