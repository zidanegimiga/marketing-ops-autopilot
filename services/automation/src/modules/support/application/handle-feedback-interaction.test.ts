import { describe, expect, it } from "vitest";
import type { AcceptRunRequest } from "../../runs/application/accept-run.ts";
import { createRecordingTeamChat } from "../../team-chat/testing/recording-team-chat.ts";
import { createInMemoryFeedbackRepository } from "../adapters/in-memory/in-memory-feedback-repository.ts";
import { sampleRecord } from "../testing/feedback-repository-contract.ts";
import { sampleEmail } from "../testing/sample-feedback.ts";
import { createHandleFeedbackInteraction } from "./handle-feedback-interaction.ts";

const user = { chatUserId: "U0WANJIRU", name: "wanjiru" };

async function setUp() {
  const feedback = createInMemoryFeedbackRepository();
  await feedback.save({ ...sampleRecord, id: "run-13", item: sampleEmail });
  const accepted: AcceptRunRequest[] = [];
  const { chat, forms } = createRecordingTeamChat();
  const handle = createHandleFeedbackInteraction({
    feedback,
    teamChat: chat,
    acceptRun: async (request) => {
      accepted.push(request);
      return { runId: "run-20", status: "running", duplicate: false };
    },
  });
  return { feedback, accepted, forms, handle };
}

const press = (actionId: string) => ({
  kind: "button" as const,
  actionId,
  value: "run-13",
  user,
  trigger: "trigger-1",
  message: null,
});

const submit = (values: Record<string, string>) => ({
  kind: "form" as const,
  formId: "edit-feedback-reply",
  privateValue: "run-13",
  values,
  user,
});

describe("feedback interactions", () => {
  it.each([
    ["send-feedback-reply", "send_email"],
    ["mark-feedback-replied", "mark_replied"],
  ])("accepts a response run for %s, keyed by the item", async (actionId, action) => {
    const { accepted, handle } = await setUp();

    expect(await handle(press(actionId))).toEqual({ kind: "done" });
    expect(accepted).toEqual([
      {
        workflow: "respond-to-feedback",
        triggerKey: "respond:run-13",
        input: { feedbackId: "run-13", action, respondedBy: "wanjiru" },
      },
    ]);
  });

  it("opens the reply form for Edit, unless the item was already answered", async () => {
    const { feedback, forms, handle } = await setUp();

    await handle(press("edit-feedback-reply"));
    await feedback.recordResponse("run-13", {
      kind: "marked_replied",
      respondedBy: "brian",
      respondedAt: new Date("2026-12-07T10:00:00.000Z"),
      subject: null,
      body: null,
    });
    await handle(press("edit-feedback-reply"));

    expect(forms).toHaveLength(1);
    expect(forms[0]).toMatchObject({ trigger: "trigger-1", form: { privateValue: "run-13" } });
  });

  it("sends the form's text, or names what is missing", async () => {
    const { accepted, handle } = await setUp();

    expect(await handle(submit({ subject: " ", body: "" }))).toEqual({
      kind: "form_errors",
      errors: { subject: "Give the email a subject", body: "Write the reply before sending" },
    });
    expect(await handle(submit({ subject: "Your invoice", body: " Corrected. " }))).toEqual({
      kind: "done",
    });
    expect(accepted).toEqual([
      {
        workflow: "respond-to-feedback",
        triggerKey: "respond:run-13",
        input: {
          feedbackId: "run-13",
          action: "send_email",
          respondedBy: "wanjiru",
          subject: "Your invoice",
          body: "Corrected.",
        },
      },
    ]);
  });
});
