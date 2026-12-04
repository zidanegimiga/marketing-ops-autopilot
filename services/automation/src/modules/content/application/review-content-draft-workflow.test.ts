import { describe, expect, it } from "vitest";
import { createFixedClock } from "../../../shared/clock.ts";
import type { KnowledgeDocument } from "../../knowledge/domain/knowledge-document.ts";
import { createRecordingStepRunner } from "../../runs/testing/recording-step-runner.ts";
import { createRecordingTeamChat } from "../../team-chat/testing/recording-team-chat.ts";
import { createInMemoryContentDraftRepository } from "../adapters/in-memory/in-memory-content-draft-repository.ts";
import { sampleDraft, sampleReviewMessage } from "../testing/content-draft-repository-contract.ts";
import { createReviewContentDraftWorkflow } from "./review-content-draft-workflow.ts";

// 22:30 in Nairobi on the 7th is already the 8th.
const now = new Date("2026-12-07T21:30:00.000Z");

async function setUp({ posted = true } = {}) {
  const drafts = createInMemoryContentDraftRepository();
  await drafts.save([sampleDraft]);
  if (posted) {
    await drafts.recordReviewMessage(sampleDraft.id, sampleReviewMessage);
  }
  const added: KnowledgeDocument[] = [];
  const chat = createRecordingTeamChat();
  const workflow = createReviewContentDraftWorkflow({
    drafts,
    knowledge: {
      async add(documents) {
        added.push(...documents);
        return { documents: documents.length, chunks: documents.length };
      },
    },
    teamChat: chat.chat,
    clock: createFixedClock(now),
    timeZone: "Africa/Nairobi",
  });
  return { drafts, added, chat, workflow };
}

describe("review content draft workflow", () => {
  it("records an approval, adds the draft to the knowledge base and updates its message", async () => {
    const { drafts, added, chat, workflow } = await setUp();
    const { steps, ran } = createRecordingStepRunner("run-8");

    await workflow.execute(
      workflow.parseInput({ draftId: sampleDraft.id, decision: "approved", reviewedBy: "wanjiru" }),
      steps,
    );

    expect(ran).toEqual(["check-draft", "record-review", "add-to-knowledge", "update-message"]);
    expect(await drafts.find(sampleDraft.id)).toMatchObject({
      status: "approved",
      reviewedBy: "wanjiru",
      reviewedAt: now,
      edited: false,
    });
    expect(added).toEqual([
      {
        id: sampleDraft.id,
        kind: "approved_post",
        title: sampleDraft.title,
        body: sampleDraft.body,
        metadata: { channel: "linkedin", topic: "gutters", approvedOn: "2026-12-08" },
      },
    ]);
    expect(chat.updates).toEqual([
      {
        posted: { channel: "C0MARKETING", messageId: "1765094400.000200" },
        message: expect.objectContaining({ actions: [] }),
      },
    ]);
    expect(chat.updates[0]?.message.sections.at(-1)).toEqual({ text: "Approved by wanjiru." });
  });

  it("approves the reviewer's edit and files it as edited", async () => {
    const { drafts, added, chat, workflow } = await setUp();
    const { steps } = createRecordingStepRunner("run-8");

    await workflow.execute(
      {
        draftId: sampleDraft.id,
        decision: "approved",
        reviewedBy: "wanjiru",
        title: sampleDraft.title,
        body: "Most homes in Nairobi need 125 mm gutters.",
      },
      steps,
    );

    expect(await drafts.find(sampleDraft.id)).toMatchObject({
      body: "Most homes in Nairobi need 125 mm gutters.",
      edited: true,
    });
    expect(added[0]?.body).toBe("Most homes in Nairobi need 125 mm gutters.");
    expect(chat.updates[0]?.message.sections.at(-1)).toMatchObject({
      title: "Approved by wanjiru, after editing",
    });
  });

  it("records a rejection without adding anything to the knowledge base", async () => {
    const { drafts, added, chat, workflow } = await setUp();
    const { steps, ran } = createRecordingStepRunner("run-8");

    await workflow.execute(
      { draftId: sampleDraft.id, decision: "rejected", reviewedBy: "brian" },
      steps,
    );

    expect(ran).toEqual(["check-draft", "record-review", "update-message"]);
    expect((await drafts.find(sampleDraft.id))?.status).toBe("rejected");
    expect(added).toEqual([]);
    expect(chat.updates[0]?.message.sections.at(-1)).toEqual({ text: "Rejected by brian." });
  });

  it("does nothing more for a draft already reviewed", async () => {
    const { added, chat, workflow } = await setUp();
    await workflow.execute(
      { draftId: sampleDraft.id, decision: "rejected", reviewedBy: "brian" },
      createRecordingStepRunner("run-8").steps,
    );
    chat.updates.length = 0;
    const { steps, ran } = createRecordingStepRunner("run-9");

    await workflow.execute(
      { draftId: sampleDraft.id, decision: "approved", reviewedBy: "wanjiru" },
      steps,
    );

    expect(ran).toEqual(["check-draft"]);
    expect(added).toEqual([]);
    expect(chat.updates).toEqual([]);
  });

  it("skips the message update when the draft was never posted", async () => {
    const { workflow } = await setUp({ posted: false });
    const { steps, ran } = createRecordingStepRunner("run-8");

    await workflow.execute(
      { draftId: sampleDraft.id, decision: "rejected", reviewedBy: "brian" },
      steps,
    );

    expect(ran).toEqual(["check-draft", "record-review"]);
  });

  it("fails for good when the draft does not exist", async () => {
    const { workflow } = await setUp();
    const { steps } = createRecordingStepRunner("run-8");

    await expect(
      workflow.execute({ draftId: "missing", decision: "approved", reviewedBy: "wanjiru" }, steps),
    ).rejects.toMatchObject({ kind: "permanent", message: "No content draft with id missing" });
  });
});
