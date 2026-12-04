import { describe, expect, it } from "vitest";
import { sampleReply } from "../testing/lead-reply-repository-contract.ts";
import { editReplyForm, replyActions, whatsAppLink } from "./reply-actions.ts";

describe("replyActions", () => {
  it("offers Send and Edit for an email", () => {
    expect(replyActions(sampleReply)).toEqual([
      {
        kind: "button",
        actionId: "send-reply",
        label: "Send",
        value: sampleReply.id,
        style: "primary",
      },
      { kind: "button", actionId: "edit-reply", label: "Edit", value: sampleReply.id },
    ]);
  });

  it("offers WhatsApp with the text filled in, and Mark as sent, for a text message", () => {
    const actions = replyActions({
      ...sampleReply,
      channel: "text_message",
      body: "Habari Achieng & family",
    });

    expect(actions).toEqual([
      {
        kind: "link",
        label: "Open in WhatsApp",
        url: "https://wa.me/254712000431?text=Habari%20Achieng%20%26%20family",
      },
      { kind: "button", actionId: "mark-reply-sent", label: "Mark as sent", value: sampleReply.id },
    ]);
  });

  it("leaves out WhatsApp when there is no phone number", () => {
    const actions = replyActions({
      ...sampleReply,
      channel: "text_message",
      recipient: { ...sampleReply.recipient, phone: null },
    });

    expect(actions.map(({ label }) => label)).toEqual(["Mark as sent"]);
  });
});

describe("whatsAppLink", () => {
  it("drops the text when the link would be too long for a chat button", () => {
    expect(whatsAppLink("+254712000431", "x".repeat(3000))).toBe("https://wa.me/254712000431");
  });
});

describe("editReplyForm", () => {
  it("fills the form with the stored subject and body, keyed by the reply id", () => {
    expect(
      editReplyForm({
        ...sampleReply,
        status: "awaiting",
        alert: null,
        escalatedAt: null,
        sentAt: null,
        sentBy: null,
      }),
    ).toEqual({
      formId: "edit-reply",
      title: "Edit the reply",
      submitLabel: "Send",
      privateValue: sampleReply.id,
      inputs: [
        {
          inputId: "subject",
          label: "Subject (to Achieng Otieno)",
          initialValue: "Your roof in South B",
          multiline: false,
        },
        { inputId: "body", label: "Message", initialValue: "Hello Achieng, ...", multiline: true },
      ],
    });
  });
});
