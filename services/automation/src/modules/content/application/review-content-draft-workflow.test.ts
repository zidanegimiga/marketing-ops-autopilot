import type { FastifyBaseLogger } from "fastify";
import { describe, expect, it } from "vitest";
import { createFixedClock } from "../../../shared/clock.ts";
import type { KnowledgeDocument } from "../../knowledge/domain/knowledge-document.ts";
import { createRecordingStepRunner } from "../../runs/testing/recording-step-runner.ts";
import { createRecordingTeamChat } from "../../team-chat/testing/recording-team-chat.ts";
import { createInMemoryContentDraftRepository } from "../adapters/in-memory/in-memory-content-draft-repository.ts";
import { createLogPostScheduler } from "../adapters/log/log-post-scheduler.ts";
import { linkedInPostingSchedule } from "../domain/posting-slots.ts";
import { sampleDraft, sampleReviewMessage } from "../testing/content-draft-repository-contract.ts";
import type { PostScheduler } from "./post-scheduler.ts";
import { createReviewContentDraftWorkflow } from "./review-content-draft-workflow.ts";

const quietLogger = { info: () => {} } as unknown as FastifyBaseLogger;

// 22:30 in Nairobi on the 7th is already the 8th.
const now = new Date("2026-12-07T21:30:00.000Z");

async function setUp({
  posted = true,
  scheduler = createLogPostScheduler(quietLogger),
}: {
  posted?: boolean;
  scheduler?: PostScheduler;
} = {}) {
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
    scheduler,
    postingSchedule: linkedInPostingSchedule,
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

    expect(ran).toEqual([
      "check-draft",
      "record-review",
      "add-to-knowledge",
      "reserve-slot",
      "schedule-post",
      "record-scheduled-post",
      "update-message",
    ]);
    expect(await drafts.find(sampleDraft.id)).toMatchObject({
      status: "approved",
      reviewedBy: "wanjiru",
      reviewedAt: now,
      edited: false,
      // Tuesday 8 December at 09:00 in Nairobi.
      publishAt: new Date("2026-12-08T06:00:00.000Z"),
      scheduledPost: { scheduler: "log", postId: "log:run-7-linkedin-1" },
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
    expect(chat.updates[0]?.message.sections.slice(-2)).toEqual([
      { text: "Approved by wanjiru." },
      { text: "Goes out on Tuesday 8 December at 09:00." },
    ]);
  });

  it("schedules the edited text, in the next free slot", async () => {
    const scheduled: Array<{ text: string; publishAt: Date }> = [];
    const scheduler: PostScheduler = {
      name: "recording",
      channels: ["linkedin"],
      async schedule({ text, publishAt }) {
        scheduled.push({ text, publishAt });
        return { scheduler: "recording", postId: `post-${scheduled.length}` };
      },
    };
    const { drafts, workflow } = await setUp({ scheduler });
    const other = { ...sampleDraft, id: "run-7-linkedin-2", position: 2 };
    await drafts.save([other]);
    await drafts.reserveSlot(other.id, [new Date("2026-12-08T06:00:00.000Z")]);

    await workflow.execute(
      {
        draftId: sampleDraft.id,
        decision: "approved",
        reviewedBy: "wanjiru",
        title: sampleDraft.title,
        body: "Most homes in Nairobi need 125 mm gutters.",
      },
      createRecordingStepRunner("run-8").steps,
    );

    expect(scheduled).toEqual([
      {
        text: "Most homes in Nairobi need 125 mm gutters.",
        publishAt: new Date("2026-12-09T06:00:00.000Z"),
      },
    ]);
  });

  it("does not schedule a channel the scheduler does not post to", async () => {
    const { drafts, workflow } = await setUp();
    const email = { ...sampleDraft, id: "run-7-email-1", channel: "email" as const };
    await drafts.save([email]);
    const { steps, ran } = createRecordingStepRunner("run-8");

    await workflow.execute(
      { draftId: email.id, decision: "approved", reviewedBy: "wanjiru" },
      steps,
    );

    expect(ran).toEqual(["check-draft", "record-review", "add-to-knowledge"]);
    expect((await drafts.find(email.id))?.publishAt).toBeNull();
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
    expect(chat.updates[0]?.message.sections.at(-2)).toMatchObject({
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
