import { describe, expect, it } from "vitest";
import { renderAsText } from "./log-team-chat.ts";

describe("renderAsText", () => {
  it("lays out the headline, fields, sections and links", () => {
    const text = renderAsText({
      summary: "Hot lead for Collins",
      headline: "Hot lead: storm damage in South B",
      fields: [
        { label: "Name", value: "Achieng Otieno" },
        { label: "Phone", value: "+254712000431" },
      ],
      sections: [
        { title: "Their message", text: "Water is coming in.\nPlease call.", quoted: true },
        { text: "Score 85" },
      ],
      links: [{ label: "Deal", url: "https://example.com/deal/1" }],
    });

    expect(text).toBe(
      [
        "Hot lead: storm damage in South B",
        "Name: Achieng Otieno",
        "Phone: +254712000431",
        "",
        "Their message",
        "> Water is coming in.",
        "> Please call.",
        "",
        "Score 85",
        "",
        "Deal: https://example.com/deal/1",
      ].join("\n"),
    );
  });
});
