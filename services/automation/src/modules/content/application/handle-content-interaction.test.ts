import { describe, expect, it } from "vitest";
import type { AcceptRunRequest } from "../../runs/application/accept-run.ts";
import { createRecordingTeamChat } from "../../team-chat/testing/recording-team-chat.ts";
import { createInMemoryContentDraftRepository } from "../adapters/in-memory/in-memory-content-draft-repository.ts";
import { sampleDraft } from "../testing/content-draft-repository-contract.ts";
import { createHandleContentInteraction } from "./handle-content-interaction.ts";

const user = { chatUserId: "U0WANJIRU", name: "wanjiru" };

async function setUp() {
  const drafts = createInMemoryContentDraftRepository();
  await drafts.save([sampleDraft]);
  const accepted: AcceptRunRequest[] = [];
  const { chat, forms } = createRecordingTeamChat();
  const handle = createHandleContentInteraction({
    drafts,
    teamChat: chat,
    acceptRun: async (request) => {
      accepted.push(request);
      return { runId: "run-9", status: "running", duplicate: false };
    },
  });
  return { drafts, accepted, forms, handle };
}

function press(actionId: string) {
  return {
    kind: "button" as const,
    actionId,
    value: sampleDraft.id,
    user,
    trigger: "trigger-1",
    message: null,
  };
}

function submit(values: Record<string, string>) {
  return {
    kind: "form" as const,
    formId: "edit-draft",
    privateValue: sampleDraft.id,
    values,
    user,
  };
}

describe("content interactions", () => {
  it.each([
    ["approve-draft", "approved"],
    ["reject-draft", "rejected"],
  ])("accepts a review run for %s, keyed by the draft", async (actionId, decision) => {
    const { accepted, handle } = await setUp();

    expect(await handle(press(actionId))).toEqual({ kind: "done" });
    expect(accepted).toEqual([
      {
        workflow: "review-content-draft",
        triggerKey: `review:${sampleDraft.id}`,
        input: { draftId: sampleDraft.id, decision, reviewedBy: "wanjiru" },
      },
    ]);
  });

  it("opens the edit form for a draft still waiting, and not for one reviewed", async () => {
    const { drafts, accepted, forms, handle } = await setUp();

    await handle(press("edit-draft"));
    await drafts.recordReview(sampleDraft.id, {
      decision: "rejected",
      title: sampleDraft.title,
      body: sampleDraft.body,
      edited: false,
      reviewedBy: "brian",
      reviewedAt: new Date("2026-12-07T09:00:00.000Z"),
    });
    await handle(press("edit-draft"));

    expect(forms).toHaveLength(1);
    expect(forms[0]).toMatchObject({
      trigger: "trigger-1",
      form: { formId: "edit-draft", privateValue: sampleDraft.id },
    });
    expect(accepted).toEqual([]);
  });

  it("approves the edited text from the form", async () => {
    const { accepted, handle } = await setUp();

    expect(await handle(submit({ title: " Gutter sizes ", body: " Edited text. " }))).toEqual({
      kind: "done",
    });
    expect(accepted).toEqual([
      {
        workflow: "review-content-draft",
        triggerKey: `review:${sampleDraft.id}`,
        input: {
          draftId: sampleDraft.id,
          decision: "approved",
          reviewedBy: "wanjiru",
          title: "Gutter sizes",
          body: "Edited text.",
        },
      },
    ]);
  });

  it("refuses a form with an empty title or text", async () => {
    const { accepted, handle } = await setUp();

    expect(await handle(submit({ title: "", body: "  " }))).toEqual({
      kind: "form_errors",
      errors: {
        title: "Give it a title before approving",
        body: "Write the text before approving",
      },
    });
    expect(accepted).toEqual([]);
  });

  it("ignores buttons and forms it does not know", async () => {
    const { accepted, handle } = await setUp();

    expect(await handle(press("send-reply"))).toEqual({ kind: "done" });
    expect(await handle({ ...submit({ body: "x" }), formId: "edit-reply" })).toEqual({
      kind: "done",
    });
    expect(accepted).toEqual([]);
  });
});
