import type {
  FeedbackAlert,
  FeedbackRecord,
  FeedbackResponse,
  NewFeedbackRecord,
} from "../domain/feedback-record.ts";

export class FeedbackNotFoundError extends Error {
  constructor(feedbackId: string) {
    super(`No feedback item with id ${feedbackId}`);
    this.name = "FeedbackNotFoundError";
  }
}

export interface FeedbackRepository {
  // Saves a triaged item. One already saved with the same id is kept as it
  // is, so a retried step does not fail on its own earlier write.
  save(record: NewFeedbackRecord): Promise<void>;
  find(feedbackId: string): Promise<FeedbackRecord | undefined>;
  // Items that arrived from `from` up to but not including `to`, oldest first.
  listReceivedBetween(from: Date, to: Date): Promise<readonly FeedbackRecord[]>;
  recordAlert(feedbackId: string, alert: FeedbackAlert): Promise<void>;
  // Records the first response only, so two people answering at once cannot
  // both count.
  recordResponse(
    feedbackId: string,
    response: FeedbackResponse,
  ): Promise<"recorded" | "already_responded">;
}
