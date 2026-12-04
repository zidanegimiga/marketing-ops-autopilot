import type { TeamMessage } from "../../team-chat/application/team-chat.ts";
import type { ScheduledPost } from "../application/post-scheduler.ts";
import type { ContentChannel } from "./channel-brief.ts";

export type DraftStatus = "awaiting" | "approved" | "rejected";

export type ReviewDecision = "approved" | "rejected";

// Where a draft was posted for review and what the message said, so it can
// be shown again with the buttons replaced.
export interface ReviewMessage {
  readonly channel: string;
  readonly messageId: string;
  readonly content: TeamMessage;
}

export interface ContentDraft {
  // The run, channel and position: a retried step writes the same rows.
  readonly id: string;
  readonly runId: string;
  readonly sourceTitle: string;
  readonly sourceUrl: string | null;
  readonly topic: string | null;
  readonly channel: ContentChannel;
  readonly position: number;
  readonly title: string;
  readonly body: string;
  // Ids of the approved pieces shown to the model.
  readonly examples: readonly string[];
  readonly status: DraftStatus;
  readonly reviewMessage: ReviewMessage | null;
  readonly createdAt: Date;
  readonly reviewedAt: Date | null;
  readonly reviewedBy: string | null;
  // Whether the reviewer changed the text before approving it.
  readonly edited: boolean;
  // The slot an approved draft was given, and the scheduler's post for it.
  readonly publishAt: Date | null;
  readonly scheduledPost: ScheduledPost | null;
}

export type NewContentDraft = Omit<
  ContentDraft,
  | "status"
  | "reviewMessage"
  | "reviewedAt"
  | "reviewedBy"
  | "edited"
  | "publishAt"
  | "scheduledPost"
>;

export function contentDraftId(runId: string, channel: ContentChannel, position: number): string {
  return `${runId}-${channel}-${position}`;
}
