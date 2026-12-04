import { describe, expect, it } from "vitest";
import type { AcceptRunRequest } from "../../runs/application/accept-run.ts";
import { createRecordingTeamChat } from "../../team-chat/testing/recording-team-chat.ts";
import { createInMemoryLeadReplyRepository } from "../adapters/in-memory/in-memory-lead-reply-repository.ts";
import { sampleReply } from "../testing/lead-reply-repository-contract.ts";
import { createHandleReplyInteraction } from "./handle-reply-interaction.ts";

const user = { chatUserId: "U0COLLINS", name: "collins" };

async function setUp() {
  const repository = createInMemoryLeadReplyRepository();
  await repository.save(sampleReply);
  const accepted: AcceptRunRequest[] = [];
  const { chat, forms } = createRecordingTeamChat();
  const handle = createHandleReplyInteraction({
    repository,
    teamChat: chat,
    acceptRun: async (request) => {
      accepted.push(request);
      return { runId: "run-9", status: "running", duplicate: false };
    },
  });
  return { repository, accepted, forms, handle };
}

function press(actionId: string) {
  return {
    kind: "button" as const,
    actionId,
    value: sampleReply.id,
    user,
    trigger: "trigger-1",
    message: null,
  };
}

describe("reply interactions", () => {
  it.each(["send-reply", "mark-reply-sent"])(
    "accepts a send run for %s, keyed by the reply",
    async (actionId) => {
      const { accepted, handle } = await setUp();

      expect(await handle(press(actionId))).toEqual({ kind: "done" });
      expect(accepted).toEqual([
        {
          workflow: "send-lead-reply",
          triggerKey: `send:${sampleReply.id}`,
          input: { replyId: sampleReply.id, sentBy: "collins" },
        },
      ]);
    },
  );

  it("opens the edit form for a reply still waiting", async () => {
    const { accepted, forms, handle } = await setUp();

    await handle(press("edit-reply"));

    expect(forms).toEqual([
      {
        trigger: "trigger-1",
        form: expect.objectContaining({ formId: "edit-reply", privateValue: sampleReply.id }),
      },
    ]);
    expect(accepted).toEqual([]);
  });

  it("opens no form for a reply already sent", async () => {
    const { repository, forms, handle } = await setUp();
    await repository.markSent(sampleReply.id, {
      subject: null,
      body: "b",
      sentBy: "halima",
      sentAt: new Date(),
    });

    await handle(press("edit-reply"));

    expect(forms).toEqual([]);
  });

  it("ignores link buttons", async () => {
    const { accepted, handle } = await setUp();

    expect(await handle(press("link-0"))).toEqual({ kind: "done" });
    expect(accepted).toEqual([]);
  });

  it("accepts a send run with the edited subject and body", async () => {
    const { accepted, handle } = await setUp();

    await handle({
      kind: "form",
      formId: "edit-reply",
      privateValue: sampleReply.id,
      values: { subject: " Your roof ", body: " Hello Achieng " },
      user,
    });

    expect(accepted[0]?.input).toEqual({
      replyId: sampleReply.id,
      sentBy: "collins",
      subject: "Your roof",
      body: "Hello Achieng",
    });
  });

  it("refuses an empty message next to the input", async () => {
    const { accepted, handle } = await setUp();

    const outcome = await handle({
      kind: "form",
      formId: "edit-reply",
      privateValue: sampleReply.id,
      values: { subject: "", body: "   " },
      user,
    });

    expect(outcome).toEqual({
      kind: "form_errors",
      errors: { body: "Write the message before sending" },
    });
    expect(accepted).toEqual([]);
  });
});
