import { beforeEach, describe, expect, it } from "vitest";
import {
  type LeadReplyRepository,
  ReplyNotFoundError,
} from "../application/lead-reply-repository.ts";
import type { NewLeadReply } from "../domain/lead-reply.ts";

export const sampleReply: NewLeadReply = {
  id: "8a0f6a8e-2c4b-4c47-9f3e-6e1d2b7c9a10",
  repId: "collins-odhiambo",
  repName: "Collins Odhiambo",
  channel: "email",
  recipient: { name: "Achieng Otieno", email: "achieng@example.com", phone: "+254712000431" },
  subject: "Your roof in South B",
  body: "Hello Achieng, ...",
  createdAt: new Date("2026-12-07T08:00:00.000Z"),
  escalationDueAt: new Date("2026-12-07T10:00:00.000Z"),
};

export const sampleAlert = {
  channel: "C0LEADS",
  messageId: "1765094400.000100",
  content: {
    summary: "Hot lead",
    headline: "Hot lead: storm damage in South B",
    fields: [{ label: "Name", value: "Achieng Otieno" }],
    sections: [],
    links: [],
  },
};
const sent = {
  subject: "Your roof in South B",
  body: "Hello Achieng, edited",
  sentBy: "Collins Odhiambo",
  sentAt: new Date("2026-12-07T08:30:00.000Z"),
};

// Behaviour every LeadReplyRepository adapter must share.
export function describeLeadReplyRepositoryContract(
  adapterName: string,
  createEmptyRepository: () => Promise<LeadReplyRepository>,
): void {
  describe(`${adapterName} lead reply repository`, () => {
    let repository: LeadReplyRepository;

    beforeEach(async () => {
      repository = await createEmptyRepository();
    });

    it("saves a reply as awaiting and finds it again", async () => {
      const saved = await repository.save(sampleReply);

      expect(saved).toEqual({
        ...sampleReply,
        status: "awaiting",
        alert: null,
        escalatedAt: null,
        sentAt: null,
        sentBy: null,
      });
      expect(await repository.find(sampleReply.id)).toEqual(saved);
    });

    it("keeps the first save when the same id is saved again", async () => {
      await repository.save(sampleReply);

      const again = await repository.save({ ...sampleReply, body: "a different draft" });

      expect(again.body).toBe("Hello Achieng, ...");
    });

    it("returns nothing for an unknown id", async () => {
      expect(await repository.find("no-such-reply")).toBeUndefined();
    });

    it("records where the alert was posted", async () => {
      await repository.save(sampleReply);

      await repository.recordAlert(sampleReply.id, sampleAlert);

      expect((await repository.find(sampleReply.id))?.alert).toEqual(sampleAlert);
    });

    it("marks a reply sent once, with what was sent", async () => {
      await repository.save(sampleReply);

      const first = await repository.markSent(sampleReply.id, sent);
      const second = await repository.markSent(sampleReply.id, { ...sent, sentBy: "Someone else" });

      expect([first, second]).toEqual(["marked", "already_sent"]);
      expect(await repository.find(sampleReply.id)).toMatchObject({
        status: "sent",
        body: "Hello Achieng, edited",
        sentBy: "Collins Odhiambo",
        sentAt: sent.sentAt,
      });
    });

    it("lists replies that are due, alerted and still awaiting, oldest first", async () => {
      const later = {
        ...sampleReply,
        id: "later",
        escalationDueAt: new Date("2026-12-07T10:30:00.000Z"),
      };
      const notAlerted = { ...sampleReply, id: "not-alerted" };
      const notDue = {
        ...sampleReply,
        id: "not-due",
        escalationDueAt: new Date("2026-12-07T12:00:00.000Z"),
      };
      const sentReply = { ...sampleReply, id: "sent" };
      const escalated = { ...sampleReply, id: "escalated" };
      for (const reply of [later, sampleReply, notAlerted, notDue, sentReply, escalated]) {
        await repository.save(reply);
        if (reply.id !== "not-alerted") {
          await repository.recordAlert(reply.id, sampleAlert);
        }
      }
      await repository.markSent("sent", sent);
      await repository.markEscalated("escalated", new Date("2026-12-07T10:00:00.000Z"));

      const due = await repository.listDueForEscalation(new Date("2026-12-07T11:00:00.000Z"), 10);

      expect(due.map((reply) => reply.id)).toEqual([sampleReply.id, "later"]);
    });

    it("limits how many due replies it lists", async () => {
      for (const id of ["a", "b", "c"]) {
        await repository.save({ ...sampleReply, id });
        await repository.recordAlert(id, sampleAlert);
      }

      expect(
        await repository.listDueForEscalation(new Date("2026-12-08T00:00:00.000Z"), 2),
      ).toHaveLength(2);
    });

    it("refuses to update a reply that does not exist", async () => {
      await expect(repository.recordAlert("missing", sampleAlert)).rejects.toBeInstanceOf(
        ReplyNotFoundError,
      );
      await expect(repository.markSent("missing", sent)).rejects.toBeInstanceOf(ReplyNotFoundError);
      await expect(repository.markEscalated("missing", new Date())).rejects.toBeInstanceOf(
        ReplyNotFoundError,
      );
    });
  });
}
