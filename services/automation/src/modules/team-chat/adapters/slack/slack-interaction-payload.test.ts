import { describe, expect, it } from "vitest";
import { readSlackInteraction } from "./slack-interaction-payload.ts";

const user = { id: "U0COLLINS", username: "collins", name: "collins.odhiambo" };

describe("readSlackInteraction", () => {
  it("reads a button press with the message it was pressed on", () => {
    expect(
      readSlackInteraction({
        type: "block_actions",
        user,
        trigger_id: "trigger-1",
        container: { type: "message", channel_id: "C0LEADS", message_ts: "1765094400.000100" },
        actions: [{ action_id: "send-reply", value: "r1", type: "button" }],
      }),
    ).toEqual({
      kind: "button",
      actionId: "send-reply",
      value: "r1",
      user: { chatUserId: "U0COLLINS", name: "collins.odhiambo" },
      trigger: "trigger-1",
      message: { channel: "C0LEADS", messageId: "1765094400.000100" },
    });
  });

  it("reads a link button, which has no value, as an empty value", () => {
    expect(
      readSlackInteraction({
        type: "block_actions",
        user: { id: "U0COLLINS" },
        trigger_id: "trigger-1",
        actions: [{ action_id: "link-2" }],
      }),
    ).toMatchObject({
      value: "",
      user: { chatUserId: "U0COLLINS", name: "U0COLLINS" },
      message: null,
    });
  });

  it("reads a submitted form by input id", () => {
    expect(
      readSlackInteraction({
        type: "view_submission",
        user,
        view: {
          callback_id: "edit-reply",
          private_metadata: "r1",
          state: {
            values: {
              subject: { subject: { type: "plain_text_input", value: "Your roof" } },
              body: { body: { type: "plain_text_input", value: "Hello Achieng" } },
              note: { note: { type: "plain_text_input", value: null } },
            },
          },
        },
      }),
    ).toEqual({
      kind: "form",
      formId: "edit-reply",
      privateValue: "r1",
      values: { subject: "Your roof", body: "Hello Achieng", note: "" },
      user: { chatUserId: "U0COLLINS", name: "collins.odhiambo" },
    });
  });

  it("ignores interactions the service does not use", () => {
    expect(readSlackInteraction({ type: "view_closed", user, view: {} })).toBeUndefined();
    expect(readSlackInteraction("not an object")).toBeUndefined();
  });
});
