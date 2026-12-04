import { describe, expect, it } from "vitest";
import { escapeText, toSlackBlocks, toSlackModal } from "./slack-blocks.ts";

const message = {
  summary: "Hot lead",
  headline: "Hot lead: storm damage in South B",
  fields: [
    { label: "Name", value: "Achieng Otieno" },
    { label: "Score", value: "85 (hot)" },
  ],
  sections: [{ title: "Their message", text: "Water <now> & fast\nPlease call", quoted: true }],
  links: [{ label: "Open the deal", url: "https://app.hubspot.com/contacts/1/record/0-3/2" }],
};

describe("toSlackBlocks", () => {
  it("turns the message into a header, fields, sections and a link line", () => {
    expect(toSlackBlocks(message)).toEqual([
      { type: "header", text: { type: "plain_text", text: "Hot lead: storm damage in South B" } },
      {
        type: "section",
        fields: [
          { type: "mrkdwn", text: "*Name*\nAchieng Otieno" },
          { type: "mrkdwn", text: "*Score*\n85 (hot)" },
        ],
      },
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text: "*Their message*\n> Water &lt;now&gt; &amp; fast\n> Please call",
        },
      },
      {
        type: "context",
        elements: [
          {
            type: "mrkdwn",
            text: "<https://app.hubspot.com/contacts/1/record/0-3/2|Open the deal>",
          },
        ],
      },
    ]);
  });

  it("keeps the spacing of a preformatted section in a code block", () => {
    const blocks = toSlackBlocks({
      ...message,
      fields: [],
      links: [],
      sections: [{ title: "By channel", text: "Google Ads   13  <+62.5%>", preformatted: true }],
    });

    expect(blocks[1]).toEqual({
      type: "section",
      text: { type: "mrkdwn", text: "*By channel*\n```\nGoogle Ads   13  &lt;+62.5%&gt;\n```" },
    });
  });

  it("splits more than ten fields across sections", () => {
    const fields = Array.from({ length: 12 }, (_, index) => ({ label: `F${index}`, value: "v" }));

    const blocks = toSlackBlocks({ ...message, fields, sections: [], links: [] });

    expect(blocks).toHaveLength(3);
  });

  it("keeps the header and section text within Slack's limits", () => {
    const blocks = toSlackBlocks({
      ...message,
      headline: "h".repeat(200),
      sections: [{ text: "s".repeat(4000) }],
      fields: [],
      links: [],
    }) as Array<{ text: { text: string } }>;

    expect(blocks[0]?.text.text).toHaveLength(150);
    expect(blocks[1]?.text.text).toHaveLength(3000);
  });
});

describe("escapeText", () => {
  it("escapes the characters Slack reads as markup", () => {
    expect(escapeText("Roofing & Exteriors <b>")).toBe("Roofing &amp; Exteriors &lt;b&gt;");
  });
});

describe("mentions and buttons", () => {
  const plain = {
    summary: "s",
    headline: "Reply still waiting",
    fields: [],
    sections: [],
    links: [],
  };

  it("mentions known Slack users by id and others by name, after the header", () => {
    const blocks = toSlackBlocks(
      {
        ...plain,
        mentions: [
          { id: "collins", name: "Collins Odhiambo" },
          { id: "halima", name: "Halima <Abdi>" },
        ],
      },
      { collins: "U0COLLINS" },
    );

    expect(blocks[1]).toEqual({
      type: "section",
      text: { type: "mrkdwn", text: "<@U0COLLINS> *Halima &lt;Abdi&gt;*" },
    });
  });

  it("ends with an actions block of value buttons and link buttons", () => {
    const blocks = toSlackBlocks({
      ...plain,
      actions: [
        { kind: "button", actionId: "send-reply", label: "Send", value: "r1", style: "primary" },
        { kind: "button", actionId: "edit-reply", label: "Edit", value: "r1" },
        { kind: "link", label: "Open in WhatsApp", url: "https://wa.me/254712000431?text=Hi" },
      ],
    });

    expect(blocks.at(-1)).toEqual({
      type: "actions",
      elements: [
        {
          type: "button",
          action_id: "send-reply",
          text: { type: "plain_text", text: "Send" },
          value: "r1",
          style: "primary",
        },
        {
          type: "button",
          action_id: "edit-reply",
          text: { type: "plain_text", text: "Edit" },
          value: "r1",
        },
        {
          type: "button",
          action_id: "link-2",
          text: { type: "plain_text", text: "Open in WhatsApp" },
          url: "https://wa.me/254712000431?text=Hi",
        },
      ],
    });
  });

  it("adds no actions block when there are no actions", () => {
    expect(toSlackBlocks(plain)).toHaveLength(1);
  });
});

describe("toSlackModal", () => {
  it("turns a form into a modal with one text input per field", () => {
    expect(
      toSlackModal({
        formId: "edit-reply",
        title: "Edit the reply to Achieng Otieno",
        submitLabel: "Send",
        privateValue: "r1",
        inputs: [
          { inputId: "subject", label: "Subject", initialValue: "Your roof", multiline: false },
          { inputId: "body", label: "Message", initialValue: "Hello", multiline: true },
        ],
      }),
    ).toEqual({
      type: "modal",
      callback_id: "edit-reply",
      private_metadata: "r1",
      title: { type: "plain_text", text: "Edit the reply to Ach..." },
      submit: { type: "plain_text", text: "Send" },
      close: { type: "plain_text", text: "Cancel" },
      blocks: [
        {
          type: "input",
          block_id: "subject",
          label: { type: "plain_text", text: "Subject" },
          element: {
            type: "plain_text_input",
            action_id: "subject",
            multiline: false,
            initial_value: "Your roof",
          },
        },
        {
          type: "input",
          block_id: "body",
          label: { type: "plain_text", text: "Message" },
          element: {
            type: "plain_text_input",
            action_id: "body",
            multiline: true,
            initial_value: "Hello",
          },
        },
      ],
    });
  });
});
