import { describe, expect, it } from "vitest";
import { createFixedClock } from "../../../shared/clock.ts";
import { createRecordingStepRunner } from "../../runs/testing/recording-step-runner.ts";
import { createRecordingTeamChat } from "../../team-chat/testing/recording-team-chat.ts";
import { createInMemoryLeadReplyRepository } from "../adapters/in-memory/in-memory-lead-reply-repository.ts";
import { sampleAlert, sampleReply } from "../testing/lead-reply-repository-contract.ts";
import {
  createEscalateLeadReplyWorkflow,
  escalationMessage,
} from "./escalate-lead-reply-workflow.ts";

const now = new Date("2026-12-07T10:01:00.000Z");
const salesLead = { id: "halima-abdi", name: "Halima Abdi" };

function setUp() {
  const repository = createInMemoryLeadReplyRepository();
  const { chat, replies } = createRecordingTeamChat();
  const workflow = createEscalateLeadReplyWorkflow({
    repository,
    teamChat: chat,
    clock: createFixedClock(now),
    salesLead,
  });
  return { repository, replies, workflow };
}

describe("escalate-lead-reply workflow", () => {
  it("posts in the alert's thread naming the rep and the sales lead, then marks it", async () => {
    const { repository, replies, workflow } = setUp();
    await repository.save(sampleReply);
    await repository.recordAlert(sampleReply.id, sampleAlert);
    const { steps, ran } = createRecordingStepRunner();

    await workflow.execute({ replyId: sampleReply.id }, steps);

    expect(ran).toEqual(["check-reply", "post-in-thread", "mark-escalated"]);
    expect(replies).toEqual([
      {
        thread: { channel: "C0LEADS", messageId: "1765094400.000100" },
        message: {
          summary: "Achieng Otieno has been waiting 2 hours for a reply",
          headline: "Achieng Otieno has been waiting 2 hours for a reply",
          mentions: [{ id: "collins-odhiambo", name: "Collins Odhiambo" }, salesLead],
          fields: [],
          sections: [
            { text: "Send the reply above, or mark it as sent if you answered another way." },
          ],
          links: [],
        },
      },
    ]);
    expect((await repository.find(sampleReply.id))?.escalatedAt).toEqual(now);
  });

  it.each([
    [
      "sent",
      async (repository: ReturnType<typeof createInMemoryLeadReplyRepository>) => {
        await repository.recordAlert(sampleReply.id, sampleAlert);
        await repository.markSent(sampleReply.id, {
          subject: null,
          body: "b",
          sentBy: "collins",
          sentAt: now,
        });
      },
    ],
    [
      "escalated",
      async (repository: ReturnType<typeof createInMemoryLeadReplyRepository>) => {
        await repository.recordAlert(sampleReply.id, sampleAlert);
        await repository.markEscalated(sampleReply.id, now);
      },
    ],
    ["never posted", async () => {}],
  ])("says nothing about a reply that was %s", async (_case, arrange) => {
    const { repository, replies, workflow } = setUp();
    await repository.save(sampleReply);
    await arrange(repository);
    const { steps, ran } = createRecordingStepRunner();

    await workflow.execute({ replyId: sampleReply.id }, steps);

    expect(ran).toEqual(["check-reply"]);
    expect(replies).toEqual([]);
  });
});

describe("escalationMessage", () => {
  it("mentions the sales lead once when they are also the rep, and counts minutes", () => {
    const message = escalationMessage(
      { rep: salesLead, recipient: "+254712000431", createdAt: "2026-12-07T09:16:00.000Z" },
      salesLead,
      now,
    );

    expect(message.mentions).toEqual([salesLead]);
    expect(message.headline).toBe("+254712000431 has been waiting 45 minutes for a reply");
  });
});
