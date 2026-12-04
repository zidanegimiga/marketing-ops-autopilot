import { describe, expect, it } from "vitest";
import { escapeText, toSlackBlocks } from "./slack-blocks.ts";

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
