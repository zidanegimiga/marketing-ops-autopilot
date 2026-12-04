import type {
  ContentDraft,
  NewContentDraft,
  ReviewDecision,
  ReviewMessage,
} from "../domain/content-draft.ts";

export interface DraftReview {
  readonly decision: ReviewDecision;
  // The text as approved: the draft's own, or the reviewer's edit.
  readonly title: string;
  readonly body: string;
  readonly edited: boolean;
  readonly reviewedBy: string;
  readonly reviewedAt: Date;
}

export class DraftNotFoundError extends Error {
  constructor(draftId: string) {
    super(`No content draft with id ${draftId}`);
    this.name = "DraftNotFoundError";
  }
}

export interface ContentDraftRepository {
  // Saves new drafts. A draft already saved with the same id is kept as it
  // is, so a retried step does not fail on its own earlier write.
  save(drafts: readonly NewContentDraft[]): Promise<void>;
  find(draftId: string): Promise<ContentDraft | undefined>;
  recordReviewMessage(draftId: string, message: ReviewMessage): Promise<void>;
  // Records the decision, unless the draft was already reviewed.
  recordReview(draftId: string, review: DraftReview): Promise<"recorded" | "already_reviewed">;
}
