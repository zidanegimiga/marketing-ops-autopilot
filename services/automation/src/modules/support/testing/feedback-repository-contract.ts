import { beforeEach, describe, expect, it } from "vitest";
import {
  FeedbackNotFoundError,
  type FeedbackRepository,
} from "../application/feedback-repository.ts";
import type { NewFeedbackRecord } from "../domain/feedback-record.ts";
import { sampleEmail, sampleReview } from "./sample-feedback.ts";

export const sampleRecord: NewFeedbackRecord = {
  id: "run-12",
  item: sampleReview,
  classification: {
    sentiment: "negative",
    topic: "leak_after_work",
    urgent: false,
    summary: "Ceiling wet again two months after a repair.",
  },
  corrections: ["1 or 2 stars is negative"],
  reply: {
    status: "drafted",
    body: "Thank you for telling us.\n\nThe Halden team",
    sources: [{ id: "workmanship-warranty", kind: "policy", title: "Workmanship warranty" }],
  },
  customerContactId: null,
  createdAt: new Date("2026-12-07T08:01:00.000Z"),
};

export const sampleAlert = {
  channel: "C0SUPPORT",
  messageId: "1765094400.000300",
  content: {
    summary: "Negative Google review",
    headline: "Negative Google review",
    fields: [{ label: "Topic", value: "Leak after work" }],
    sections: [{ text: sampleReview.text, quoted: true }],
    links: [],
  },
};

// Behaviour every FeedbackRepository adapter must share.
export function describeFeedbackRepositoryContract(
  adapterName: string,
  createEmptyRepository: () => Promise<FeedbackRepository>,
): void {
  describe(`${adapterName} feedback repository`, () => {
    let repository: FeedbackRepository;

    beforeEach(async () => {
      repository = await createEmptyRepository();
    });

    it("saves a triaged item and finds it again", async () => {
      const email = {
        ...sampleRecord,
        id: "run-13",
        item: sampleEmail,
        corrections: [],
        reply: { status: "withheld" as const, problems: ["the reply has 7 words"] },
        customerContactId: "501",
      };

      await repository.save(sampleRecord);
      await repository.save(email);

      expect(await repository.find(sampleRecord.id)).toEqual({
        ...sampleRecord,
        alert: null,
        response: null,
      });
      expect(await repository.find(email.id)).toEqual({ ...email, alert: null, response: null });
      expect(await repository.find("run-14")).toBeUndefined();
    });

    it("keeps a saved item when the same id is saved again", async () => {
      await repository.save(sampleRecord);
      await repository.save({ ...sampleRecord, corrections: [] });

      expect((await repository.find(sampleRecord.id))?.corrections).toEqual(
        sampleRecord.corrections,
      );
    });

    it("records the first response only", async () => {
      const emailed = {
        kind: "emailed" as const,
        respondedBy: "wanjiru",
        respondedAt: new Date("2026-12-07T10:15:00.000Z"),
        subject: "Re: Invoice question",
        body: "Thank you for checking.",
      };
      await repository.save(sampleRecord);

      expect(await repository.recordResponse(sampleRecord.id, emailed)).toBe("recorded");
      expect(
        await repository.recordResponse(sampleRecord.id, {
          kind: "marked_replied",
          respondedBy: "brian",
          respondedAt: new Date("2026-12-07T10:16:00.000Z"),
          subject: null,
          body: null,
        }),
      ).toBe("already_responded");

      expect((await repository.find(sampleRecord.id))?.response).toEqual(emailed);
      await expect(repository.recordResponse("missing", emailed)).rejects.toThrow(
        FeedbackNotFoundError,
      );
    });

    it("lists items by when they arrived, oldest first", async () => {
      const arrivedAt = (id: string, receivedAt: string) => ({
        ...sampleRecord,
        id,
        item: { ...sampleReview, receivedAt },
      });
      await repository.save(arrivedAt("late", "2026-12-13T20:59:59.000Z"));
      await repository.save(arrivedAt("early", "2026-12-06T21:00:00.000Z"));
      await repository.save(arrivedAt("before", "2026-12-06T20:59:59.000Z"));
      await repository.save(arrivedAt("after", "2026-12-13T21:00:00.000Z"));

      const listed = await repository.listReceivedBetween(
        new Date("2026-12-06T21:00:00.000Z"),
        new Date("2026-12-13T21:00:00.000Z"),
      );

      expect(listed.map(({ id }) => id)).toEqual(["early", "late"]);
      expect(listed[0]?.response).toBeNull();
    });

    it("records where the item was posted", async () => {
      await repository.save(sampleRecord);

      await repository.recordAlert(sampleRecord.id, sampleAlert);

      expect((await repository.find(sampleRecord.id))?.alert).toEqual(sampleAlert);
      await expect(repository.recordAlert("missing", sampleAlert)).rejects.toThrow(
        FeedbackNotFoundError,
      );
    });
  });
}
