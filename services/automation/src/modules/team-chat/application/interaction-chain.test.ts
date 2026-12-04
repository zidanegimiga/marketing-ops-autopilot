import { describe, expect, it } from "vitest";
import { createInteractionChain } from "./interaction-chain.ts";
import type { TeamChatInteraction } from "./team-chat-interactions.ts";

const user = { chatUserId: "U0WANJIRU", name: "wanjiru" };

const button = (actionId: string): TeamChatInteraction => ({
  kind: "button",
  actionId,
  value: "x",
  user,
  trigger: "trigger-1",
  message: null,
});

const form = (formId: string): TeamChatInteraction => ({
  kind: "form",
  formId,
  privateValue: "x",
  values: {},
  user,
});

describe("interaction chain", () => {
  it("hands each interaction to the handler that takes its id", async () => {
    const handled: string[] = [];
    const handler = (name: string) => async () => {
      handled.push(name);
      return { kind: "done" as const };
    };
    const chain = createInteractionChain([
      { ids: { actionIds: ["send-reply"], formIds: ["edit-reply"] }, handle: handler("replies") },
      {
        ids: { actionIds: ["approve-draft"], formIds: ["edit-draft"] },
        handle: handler("content"),
      },
    ]);

    await chain(button("approve-draft"));
    await chain(form("edit-reply"));
    await chain(button("send-reply"));
    await chain(form("edit-draft"));

    expect(handled).toEqual(["content", "replies", "replies", "content"]);
  });

  it("answers done for anything no handler takes, and passes on form errors", async () => {
    const chain = createInteractionChain([
      {
        ids: { actionIds: [], formIds: ["edit-draft"] },
        handle: async () => ({ kind: "form_errors", errors: { body: "Write the text" } }),
      },
    ]);

    expect(await chain(button("open-whatsapp"))).toEqual({ kind: "done" });
    expect(await chain(form("edit-draft"))).toEqual({
      kind: "form_errors",
      errors: { body: "Write the text" },
    });
  });
});
