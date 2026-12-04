import { describe, expect, it } from "vitest";
import { createFixedClock } from "../../../shared/clock.ts";
import type { EmailSender, OutgoingEmail } from "../../email/application/email-sender.ts";
import { createRecordingStepRunner } from "../../runs/testing/recording-step-runner.ts";
import { createRecordingTeamChat } from "../../team-chat/testing/recording-team-chat.ts";
import { createInMemoryLeadReplyRepository } from "../adapters/in-memory/in-memory-lead-reply-repository.ts";
import { sampleAlert, sampleReply } from "../testing/lead-reply-repository-contract.ts";
import { alertAfterSending, createSendLeadReplyWorkflow } from "./send-lead-reply-workflow.ts";

const now = new Date("2026-12-07T08:20:00.000Z");

function setUp() {
  const repository = createInMemoryLeadReplyRepository();
  const emails: OutgoingEmail[] = [];
  const emailSender: EmailSender = {
    name: "recording",
    async send(email) {
      emails.push(email);
      return { messageId: `email-${emails.length}` };
    },
  };
  const { chat, updates } = createRecordingTeamChat();
  const workflow = createSendLeadReplyWorkflow({
    repository,
    emailSender,
    teamChat: chat,
    clock: createFixedClock(now),
  });
  return { repository, emails, updates, workflow };
}

async function savedWithAlert(
  repository: ReturnType<typeof createInMemoryLeadReplyRepository>,
  reply = sampleReply,
) {
  await repository.save(reply);
  await repository.recordAlert(reply.id, sampleAlert);
}

describe("send-lead-reply workflow", () => {
  it("emails the draft from the rep, marks it sent and replaces the buttons", async () => {
    const { repository, emails, updates, workflow } = setUp();
    await savedWithAlert(repository);
    const { steps, ran } = createRecordingStepRunner("run-7");

    await workflow.execute(
      workflow.parseInput({ replyId: sampleReply.id, sentBy: "collins" }),
      steps,
    );

    expect(ran).toEqual(["check-reply", "send-email", "mark-sent", "update-alert"]);
    expect(emails).toEqual([
      {
        to: { email: "achieng@example.com", name: "Achieng Otieno" },
        fromName: "Collins Odhiambo",
        subject: "Your roof in South B",
        text: "Hello Achieng, ...",
        idempotencyKey: "run-7:send-email",
      },
    ]);
    expect(await repository.find(sampleReply.id)).toMatchObject({
      status: "sent",
      sentBy: "collins",
      sentAt: now,
    });
    expect(updates).toEqual([
      {
        posted: { channel: "C0LEADS", messageId: "1765094400.000100" },
        message: expect.objectContaining({
          actions: [],
          sections: [{ text: "Emailed by collins." }],
        }),
      },
    ]);
  });

  it("sends the edited text and shows it in the alert", async () => {
    const { repository, emails, updates, workflow } = setUp();
    await savedWithAlert(repository);
    const { steps } = createRecordingStepRunner();

    await workflow.execute(
      workflow.parseInput({
        replyId: sampleReply.id,
        sentBy: "collins",
        subject: "Your roof, South B",
        body: "Hello Achieng, I will call at 2pm.",
      }),
      steps,
    );

    expect(emails[0]).toMatchObject({
      subject: "Your roof, South B",
      text: "Hello Achieng, I will call at 2pm.",
    });
    expect(await repository.find(sampleReply.id)).toMatchObject({
      body: "Hello Achieng, I will call at 2pm.",
    });
    expect(updates[0]?.message.sections.at(-1)).toEqual({
      title: "Emailed by collins, after editing",
      text: "Subject: Your roof, South B\n\nHello Achieng, I will call at 2pm.",
      quoted: true,
    });
  });

  it("sends no email for a text message the rep sent from their phone", async () => {
    const { repository, emails, workflow } = setUp();
    await savedWithAlert(repository, { ...sampleReply, channel: "text_message", subject: null });
    const { steps, ran } = createRecordingStepRunner();

    await workflow.execute(
      workflow.parseInput({ replyId: sampleReply.id, sentBy: "collins" }),
      steps,
    );

    expect(ran).toEqual(["check-reply", "mark-sent", "update-alert"]);
    expect(emails).toEqual([]);
  });

  it("does nothing for a reply that was already sent", async () => {
    const { repository, emails, updates, workflow } = setUp();
    await savedWithAlert(repository);
    await repository.markSent(sampleReply.id, {
      subject: null,
      body: "b",
      sentBy: "halima",
      sentAt: now,
    });
    const { steps, ran } = createRecordingStepRunner();

    await workflow.execute(
      workflow.parseInput({ replyId: sampleReply.id, sentBy: "collins" }),
      steps,
    );

    expect(ran).toEqual(["check-reply"]);
    expect(emails).toEqual([]);
    expect(updates).toEqual([]);
  });

  it("finishes a resent run from its stored check, after the reply was marked sent", async () => {
    const { repository, emails, updates, workflow } = setUp();
    await savedWithAlert(repository);
    const first = createRecordingStepRunner();
    await workflow.execute(
      workflow.parseInput({ replyId: sampleReply.id, sentBy: "collins" }),
      first.steps,
    );
    // The alert update failed the first time; the resend skips what succeeded.
    const { "update-alert": _failed, ...completed } = Object.fromEntries(first.outputs);
    const resent = createRecordingStepRunner("run-1", completed);

    await workflow.execute(
      workflow.parseInput({ replyId: sampleReply.id, sentBy: "collins" }),
      resent.steps,
    );

    expect(resent.ran).toEqual(["update-alert"]);
    expect(emails).toHaveLength(1);
    expect(updates).toHaveLength(2);
  });

  it("fails for good when the reply does not exist", async () => {
    const { workflow } = setUp();
    const { steps } = createRecordingStepRunner();

    await expect(
      workflow.execute(workflow.parseInput({ replyId: "missing", sentBy: "collins" }), steps),
    ).rejects.toMatchObject({ kind: "permanent", message: "No lead reply with id missing" });
  });

  it("refuses an empty edited body", () => {
    const { workflow } = setUp();

    expect(() => workflow.parseInput({ replyId: "r1", sentBy: "collins", body: "  " })).toThrow();
  });
});

describe("alertAfterSending", () => {
  it("says a text message was sent from a phone", () => {
    const message = alertAfterSending(
      {
        ...sampleAlert.content,
        actions: [{ kind: "button", actionId: "a", label: "A", value: "v" }],
      },
      { channel: "text_message", subject: null, body: "b", edited: false },
      "njeri",
    );

    expect(message.actions).toEqual([]);
    expect(message.sections.at(-1)).toEqual({ text: "Sent from a phone by njeri." });
  });
});
