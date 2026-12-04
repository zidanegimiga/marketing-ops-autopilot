import { describe, expect, it } from "vitest";
import { createFixedClock } from "../../../shared/clock.ts";
import { createInMemoryCrm } from "../../crm/adapters/memory/in-memory-crm.ts";
import { createRecordingStepRunner } from "../../runs/testing/recording-step-runner.ts";
import { createRecordingTeamChat } from "../../team-chat/testing/recording-team-chat.ts";
import { createInMemoryFeedbackRepository } from "../adapters/in-memory/in-memory-feedback-repository.ts";
import type { Classification } from "../domain/feedback.ts";
import { sampleEmail, sampleReview, sampleSources } from "../testing/sample-feedback.ts";
import type { ClassifyFeedback } from "./classify-feedback.ts";
import type { DraftSupportReply, SupportReplyRequest } from "./draft-support-reply.ts";
import { createTriageFeedbackWorkflow } from "./triage-feedback-workflow.ts";

const now = new Date("2026-12-07T08:01:00.000Z");

async function setUp(reading: Partial<Classification> = {}) {
  const classification: Classification = {
    sentiment: "negative",
    topic: "leak_after_work",
    urgent: false,
    summary: "Ceiling wet again two months after a repair.",
    ...reading,
  };
  const classify: ClassifyFeedback = async () => ({
    classification,
    corrections: [],
    model: "scripted-model",
    attempts: 1,
  });
  const drafts: SupportReplyRequest[] = [];
  const draftReply: DraftSupportReply = async (request) => {
    drafts.push(request);
    return {
      status: "drafted",
      body: "Thank you for telling us.\n\nThe Halden team",
      cited: sampleSources.slice(0, 1),
      model: "scripted-model",
      attempts: 1,
    };
  };
  const crm = createInMemoryCrm();
  const feedback = createInMemoryFeedbackRepository();
  const chat = createRecordingTeamChat();
  const workflow = createTriageFeedbackWorkflow({
    classify,
    findSources: async () => sampleSources,
    draftReply,
    crm,
    feedback,
    teamChat: chat.chat,
    clock: createFixedClock(now),
    timeZone: "Africa/Nairobi",
  });
  return { crm, feedback, chat, drafts, workflow };
}

describe("triage feedback workflow", () => {
  it("drafts a reply to a negative review, saves it and posts it to the support channel", async () => {
    const { feedback, chat, drafts, workflow } = await setUp();
    const { steps, ran } = createRecordingStepRunner("run-12");

    await workflow.execute(workflow.parseInput(sampleReview), steps);

    expect(ran).toEqual([
      "classify",
      "find-sources",
      "draft-reply",
      "save-feedback",
      "post-alert",
      "remember-alert",
    ]);
    expect(drafts[0]?.sources).toEqual(sampleSources);
    expect(chat.posts).toEqual([{ destination: "support", message: expect.anything() }]);
    expect(await feedback.find("run-12")).toMatchObject({
      item: sampleReview,
      reply: {
        status: "drafted",
        sources: [{ id: "workmanship-warranty", kind: "policy", title: "Workmanship warranty" }],
      },
      customerContactId: null,
      alert: { channel: "support", messageId: "message-1" },
      createdAt: now,
    });
  });

  it("looks the customer up in the CRM when the email gives an address", async () => {
    const { crm, feedback, chat, workflow } = await setUp({
      sentiment: "neutral",
      topic: "pricing",
    });
    await crm.findOrCreateContact({
      name: "Daniel Kiprop",
      email: "daniel.kiprop@example.com",
      phone: null,
      area: "Karen",
    });
    const { steps, ran } = createRecordingStepRunner("run-13");

    await workflow.execute(workflow.parseInput(sampleEmail), steps);

    expect(ran).toContain("find-customer");
    expect((await feedback.find("run-13"))?.customerContactId).toBe("contact-1");
    expect(chat.posts[0]?.message.sections).toContainEqual({
      title: "In HubSpot",
      text: "Daniel Kiprop, no deals.",
    });
  });

  it("only records praise, with no reply and no alert", async () => {
    const { feedback, chat, drafts, workflow } = await setUp({
      sentiment: "positive",
      topic: "praise",
    });
    const { steps, ran } = createRecordingStepRunner("run-14");

    await workflow.execute(workflow.parseInput({ ...sampleReview, rating: 5 }), steps);

    expect(ran).toEqual(["classify", "save-feedback"]);
    expect(drafts).toEqual([]);
    expect(chat.posts).toEqual([]);
    expect(await feedback.find("run-14")).toMatchObject({
      reply: { status: "not_needed" },
      alert: null,
    });
  });

  it("keeps the time it was received in UTC", async () => {
    const { workflow } = await setUp();

    expect(
      workflow.parseInput({ ...sampleReview, receivedAt: "2026-12-07T11:00:00+03:00" }).receivedAt,
    ).toBe("2026-12-07T08:00:00.000Z");
  });
});
