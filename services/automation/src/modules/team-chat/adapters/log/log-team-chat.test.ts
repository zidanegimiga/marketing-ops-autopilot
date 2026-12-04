import type { FastifyBaseLogger } from "fastify";
import { describe, expect, it } from "vitest";
import { createLogTeamChat, renderAsText } from "./log-team-chat.ts";

function recordingLogger() {
  const lines: Array<{ fields: Record<string, unknown>; message: string }> = [];
  const logger = {
    info: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
  } as unknown as FastifyBaseLogger;
  return { logger, lines };
}

const plain = { summary: "Reply sent", headline: "Sent", fields: [], sections: [], links: [] };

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

  it("names the people mentioned and lists the buttons", () => {
    const text = renderAsText({
      ...plain,
      mentions: [
        { id: "collins", name: "Collins Odhiambo" },
        { id: "halima", name: "Halima Abdi" },
      ],
      actions: [
        { kind: "button", actionId: "send", label: "Send", value: "r1", style: "primary" },
        { kind: "link", label: "Open in WhatsApp", url: "https://wa.me/254712000431" },
      ],
    });

    expect(text).toBe(
      ["Sent", "For: Collins Odhiambo, Halima Abdi", "", "[Send] [Open in WhatsApp]"].join("\n"),
    );
  });
});

describe("log team chat", () => {
  it("numbers posts and thread replies in one sequence, keeping the channel", async () => {
    const { logger, lines } = recordingLogger();
    const chat = createLogTeamChat(logger);

    const first = await chat.post("leads", plain);
    const reply = await chat.reply(first, plain);
    await chat.update(first, plain);

    expect(first).toEqual({ channel: "leads", messageId: "log-1" });
    expect(reply).toEqual({ channel: "leads", messageId: "log-2" });
    expect(lines[1]?.fields).toMatchObject({ thread: "log-1" });
    expect(lines[2]?.fields).toMatchObject({ updates: "log-1" });
  });
});
