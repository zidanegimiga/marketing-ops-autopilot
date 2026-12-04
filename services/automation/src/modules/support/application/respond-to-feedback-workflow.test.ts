import { describe, expect, it } from "vitest";
import { createFixedClock } from "../../../shared/clock.ts";
import type { OutgoingEmail } from "../../email/application/email-sender.ts";
import { createRecordingStepRunner } from "../../runs/testing/recording-step-runner.ts";
import { createRecordingTeamChat } from "../../team-chat/testing/recording-team-chat.ts";
import { createInMemoryFeedbackRepository } from "../adapters/in-memory/in-memory-feedback-repository.ts";
import { sampleAlert, sampleRecord } from "../testing/feedback-repository-contract.ts";
import { sampleEmail } from "../testing/sample-feedback.ts";
import { createRespondToFeedbackWorkflow, describeWait } from "./respond-to-feedback-workflow.ts";

// 2 hours 16 minutes after the sample email arrived at 09:30 UTC.
const now = new Date("2026-12-07T11:46:00.000Z");

const emailRecord = { ...sampleRecord, id: "run-13", item: sampleEmail };

async function setUp(record = emailRecord) {
  const feedback = createInMemoryFeedbackRepository();
  await feedback.save(record);
  await feedback.recordAlert(record.id, sampleAlert);
  const sent: OutgoingEmail[] = [];
  const chat = createRecordingTeamChat();
  const workflow = createRespondToFeedbackWorkflow({
    feedback,
    emailSender: {
      name: "recording",
      async send(email) {
        sent.push(email);
        return { messageId: `message-${sent.length}` };
      },
    },
    teamChat: chat.chat,
    clock: createFixedClock(now),
  });
  return { feedback, sent, chat, workflow };
}

describe("respond to feedback workflow", () => {
  it("emails the drafted reply, records the response and updates the alert", async () => {
    const { feedback, sent, chat, workflow } = await setUp();
    const { steps, ran } = createRecordingStepRunner("run-20");

    await workflow.execute(
      workflow.parseInput({ feedbackId: "run-13", action: "send_email", respondedBy: "wanjiru" }),
      steps,
    );

    expect(ran).toEqual(["check-feedback", "send-email", "record-response", "update-alert"]);
    expect(sent).toEqual([
      {
        to: { email: "daniel.kiprop@example.com", name: "Daniel Kiprop" },
        fromName: "Halden Roofing & Exteriors",
        subject: "Re: Invoice question",
        text: "Thank you for telling us.\n\nThe Halden team",
        idempotencyKey: "run-20:send-email",
      },
    ]);
    expect((await feedback.find("run-13"))?.response).toEqual({
      kind: "emailed",
      respondedBy: "wanjiru",
      respondedAt: now,
      subject: "Re: Invoice question",
      body: "Thank you for telling us.\n\nThe Halden team",
    });
    expect(chat.updates).toEqual([
      {
        posted: { channel: "C0SUPPORT", messageId: "1765094400.000300" },
        message: expect.objectContaining({ actions: [] }),
      },
    ]);
    expect(chat.updates[0]?.message.sections.at(-1)).toEqual({
      text: "Emailed by wanjiru, 2 hours 16 minutes after it arrived.",
    });
  });

  it("sends the reviewer's own text and shows it on the alert", async () => {
    const { sent, chat, workflow } = await setUp();

    await workflow.execute(
      {
        feedbackId: "run-13",
        action: "send_email",
        respondedBy: "wanjiru",
        subject: "Your invoice",
        body: "We have corrected it.",
      },
      createRecordingStepRunner("run-20").steps,
    );

    expect(sent[0]).toMatchObject({ subject: "Your invoice", text: "We have corrected it." });
    expect(chat.updates[0]?.message.sections.at(-1)).toEqual({
      title: "Emailed by wanjiru, 2 hours 16 minutes after it arrived",
      text: "Subject: Your invoice\n\nWe have corrected it.",
      quoted: true,
    });
  });

  it("marks a review as replied without sending anything", async () => {
    const { feedback, sent, workflow } = await setUp(sampleRecord);
    const { steps, ran } = createRecordingStepRunner("run-21");

    await workflow.execute(
      { feedbackId: "run-12", action: "mark_replied", respondedBy: "brian" },
      steps,
    );

    expect(ran).toEqual(["check-feedback", "record-response", "update-alert"]);
    expect(sent).toEqual([]);
    expect((await feedback.find("run-12"))?.response).toMatchObject({
      kind: "marked_replied",
      subject: null,
      body: null,
    });
  });

  it("does nothing more for an item already answered", async () => {
    const { sent, chat, workflow } = await setUp();
    await workflow.execute(
      { feedbackId: "run-13", action: "mark_replied", respondedBy: "brian" },
      createRecordingStepRunner("run-21").steps,
    );
    chat.updates.length = 0;
    const { steps, ran } = createRecordingStepRunner("run-22");

    await workflow.execute(
      { feedbackId: "run-13", action: "send_email", respondedBy: "wanjiru" },
      steps,
    );

    expect(ran).toEqual(["check-feedback"]);
    expect(sent).toEqual([]);
    expect(chat.updates).toEqual([]);
  });

  it("refuses to send a withheld draft or to email a customer with no address", async () => {
    const withheld = await setUp({
      ...emailRecord,
      reply: { status: "withheld", problems: ["too short"] },
    });
    const noAddress = await setUp({
      ...emailRecord,
      item: { ...sampleEmail, customer: { name: "Daniel Kiprop" } },
    });
    const send = { feedbackId: "run-13", action: "send_email" as const, respondedBy: "wanjiru" };

    await expect(
      withheld.workflow.execute(send, createRecordingStepRunner().steps),
    ).rejects.toMatchObject({ kind: "permanent", message: expect.stringContaining("Write reply") });
    await expect(
      noAddress.workflow.execute(send, createRecordingStepRunner().steps),
    ).rejects.toMatchObject({ kind: "permanent", message: expect.stringContaining("no email") });
  });

  it.each([
    [0, "0 minutes"],
    [1, "1 minute"],
    [60, "1 hour"],
    [136, "2 hours 16 minutes"],
    [1440, "1 day"],
    [1620, "1 day 3 hours"],
  ])("describes a wait of %i minutes as %s", (minutes, text) => {
    expect(describeWait(minutes)).toBe(text);
  });
});
