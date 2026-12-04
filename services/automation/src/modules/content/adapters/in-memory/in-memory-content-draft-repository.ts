import {
  type ContentDraftRepository,
  DraftNotFoundError,
} from "../../application/content-draft-repository.ts";
import type { ContentDraft } from "../../domain/content-draft.ts";

export function createInMemoryContentDraftRepository(): ContentDraftRepository {
  const drafts = new Map<string, ContentDraft>();

  function existing(draftId: string): ContentDraft {
    const draft = drafts.get(draftId);
    if (draft === undefined) {
      throw new DraftNotFoundError(draftId);
    }
    return draft;
  }

  return {
    async save(newDrafts) {
      for (const draft of newDrafts) {
        if (!drafts.has(draft.id)) {
          drafts.set(draft.id, {
            ...draft,
            examples: [...draft.examples],
            status: "awaiting",
            reviewMessage: null,
            reviewedAt: null,
            reviewedBy: null,
            edited: false,
            publishAt: null,
            scheduledPost: null,
          });
        }
      }
    },
    async find(draftId) {
      return drafts.get(draftId);
    },
    async recordReviewMessage(draftId, reviewMessage) {
      drafts.set(draftId, { ...existing(draftId), reviewMessage });
    },
    async recordReview(draftId, { decision, title, body, edited, reviewedBy, reviewedAt }) {
      const draft = existing(draftId);
      if (draft.status !== "awaiting") {
        return "already_reviewed";
      }
      drafts.set(draftId, {
        ...draft,
        status: decision,
        title,
        body,
        edited,
        reviewedBy,
        reviewedAt,
      });
      return "recorded";
    },
    async reserveSlot(draftId, slots) {
      const draft = existing(draftId);
      if (draft.publishAt !== null) {
        return draft.publishAt;
      }
      const taken = new Set(
        [...drafts.values()]
          .filter(({ channel, publishAt }) => channel === draft.channel && publishAt !== null)
          .map(({ publishAt }) => publishAt?.getTime()),
      );
      const free = slots.find((slot) => !taken.has(slot.getTime()));
      if (free === undefined) {
        return null;
      }
      drafts.set(draftId, { ...draft, publishAt: free });
      return free;
    },
    async recordScheduledPost(draftId, scheduledPost) {
      drafts.set(draftId, { ...existing(draftId), scheduledPost });
    },
  };
}
