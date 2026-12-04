import { beforeEach, describe, expect, it } from "vitest";
import {
  type ContentDraftRepository,
  DraftNotFoundError,
} from "../application/content-draft-repository.ts";
import type { NewContentDraft } from "../domain/content-draft.ts";

export const sampleDraft: NewContentDraft = {
  id: "run-7-linkedin-1",
  runId: "run-7",
  sourceTitle: "Sizing gutters for the long rains",
  sourceUrl: "https://halden.example/blog/gutter-sizing",
  topic: "gutters",
  channel: "linkedin",
  position: 1,
  title: "Gutter sizes",
  body: "Most homes need 125 mm gutters.",
  examples: ["long-rains-gutter-check", "gutter-guards-under-trees"],
  createdAt: new Date("2026-12-07T08:00:00.000Z"),
};

export const sampleReviewMessage = {
  channel: "C0MARKETING",
  messageId: "1765094400.000200",
  content: {
    summary: "LinkedIn post 1 of 2",
    headline: "LinkedIn post 1 of 2",
    fields: [{ label: "Label", value: "Gutter sizes" }],
    sections: [{ text: "Most homes need 125 mm gutters.", quoted: true }],
    links: [],
  },
};

const approval = {
  decision: "approved" as const,
  title: "Gutter sizes",
  body: "Most homes need 125 mm gutters, edited.",
  edited: true,
  reviewedBy: "Wanjiru Kamau",
  reviewedAt: new Date("2026-12-07T09:00:00.000Z"),
};

// Behaviour every ContentDraftRepository adapter must share.
export function describeContentDraftRepositoryContract(
  adapterName: string,
  createEmptyRepository: () => Promise<ContentDraftRepository>,
): void {
  describe(`${adapterName} content draft repository`, () => {
    let repository: ContentDraftRepository;

    beforeEach(async () => {
      repository = await createEmptyRepository();
    });

    it("saves drafts as awaiting review and finds them again", async () => {
      const second = {
        ...sampleDraft,
        id: "run-7-email-1",
        channel: "email" as const,
        examples: [],
      };

      await repository.save([sampleDraft, second]);

      expect(await repository.find(sampleDraft.id)).toEqual({
        ...sampleDraft,
        status: "awaiting",
        reviewMessage: null,
        reviewedAt: null,
        reviewedBy: null,
        edited: false,
        publishAt: null,
        scheduledPost: null,
      });
      expect((await repository.find(second.id))?.examples).toEqual([]);
      expect(await repository.find("run-7-newsletter-1")).toBeUndefined();
    });

    it("keeps a saved draft when the same id is saved again", async () => {
      await repository.save([sampleDraft]);
      await repository.save([{ ...sampleDraft, body: "Different text" }]);
      await repository.save([]);

      expect((await repository.find(sampleDraft.id))?.body).toBe(sampleDraft.body);
    });

    it("records where the draft was posted for review", async () => {
      await repository.save([sampleDraft]);

      await repository.recordReviewMessage(sampleDraft.id, sampleReviewMessage);

      expect((await repository.find(sampleDraft.id))?.reviewMessage).toEqual(sampleReviewMessage);
    });

    it("records the first review only", async () => {
      await repository.save([sampleDraft]);

      expect(await repository.recordReview(sampleDraft.id, approval)).toBe("recorded");
      expect(
        await repository.recordReview(sampleDraft.id, {
          ...approval,
          decision: "rejected",
          reviewedBy: "Brian Mutua",
        }),
      ).toBe("already_reviewed");

      expect(await repository.find(sampleDraft.id)).toMatchObject({
        status: "approved",
        body: approval.body,
        edited: true,
        reviewedBy: "Wanjiru Kamau",
        reviewedAt: approval.reviewedAt,
      });
    });

    it("gives each draft on a channel its own slot, and keeps it on a retry", async () => {
      const slots = [new Date("2026-12-08T06:00:00.000Z"), new Date("2026-12-09T06:00:00.000Z")];
      const second = { ...sampleDraft, id: "run-7-linkedin-2", position: 2 };
      const newsletter = {
        ...sampleDraft,
        id: "run-7-newsletter-1",
        channel: "newsletter" as const,
      };
      await repository.save([sampleDraft, second, newsletter]);

      expect(await repository.reserveSlot(sampleDraft.id, slots)).toEqual(slots[0]);
      expect(await repository.reserveSlot(sampleDraft.id, slots.slice(1))).toEqual(slots[0]);
      expect(await repository.reserveSlot(second.id, slots)).toEqual(slots[1]);
      expect(await repository.reserveSlot(newsletter.id, slots)).toEqual(slots[0]);
      expect((await repository.find(second.id))?.publishAt).toEqual(slots[1]);
    });

    it("finds no slot when every one is taken", async () => {
      const slot = new Date("2026-12-08T06:00:00.000Z");
      const second = { ...sampleDraft, id: "run-7-linkedin-2", position: 2 };
      await repository.save([sampleDraft, second]);
      await repository.reserveSlot(sampleDraft.id, [slot]);

      expect(await repository.reserveSlot(second.id, [slot])).toBeNull();
      expect((await repository.find(second.id))?.publishAt).toBeNull();
    });

    it("records the scheduler's post", async () => {
      await repository.save([sampleDraft]);

      await repository.recordScheduledPost(sampleDraft.id, {
        scheduler: "buffer",
        postId: "post-41",
      });

      expect((await repository.find(sampleDraft.id))?.scheduledPost).toEqual({
        scheduler: "buffer",
        postId: "post-41",
      });
    });

    it("says when the draft does not exist", async () => {
      await expect(repository.recordReview("missing", approval)).rejects.toThrow(
        DraftNotFoundError,
      );
      await expect(repository.recordReviewMessage("missing", sampleReviewMessage)).rejects.toThrow(
        DraftNotFoundError,
      );
      await expect(repository.reserveSlot("missing", [])).rejects.toThrow(DraftNotFoundError);
      await expect(
        repository.recordScheduledPost("missing", { scheduler: "log", postId: "log:missing" }),
      ).rejects.toThrow(DraftNotFoundError);
    });
  });
}
