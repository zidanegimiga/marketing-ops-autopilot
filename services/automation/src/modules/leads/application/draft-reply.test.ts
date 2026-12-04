import { describe, expect, it } from "vitest";
import { createGenerateStructured } from "../../models/application/generate-structured.ts";
import { createScriptedModelProvider } from "../../models/testing/scripted-model-provider.ts";
import { buildLead } from "../testing/build-lead.ts";
import { createDraftReply } from "./draft-reply.ts";

const emailAnswer = JSON.stringify({
  subject: "Your roof in Kilimani",
  body: "Hi Brian,\n\nThanks for getting in touch about the rusted sheets. ...\n",
});

function draftWith(...answers: string[]) {
  const provider = createScriptedModelProvider(answers);
  return { draftReply: createDraftReply(createGenerateStructured(provider)), provider };
}

describe("draftReply", () => {
  it("drafts an email when the lead has an address and signs it as the rep", async () => {
    const { draftReply } = draftWith(emailAnswer);

    const draft = await draftReply({ lead: buildLead(), repName: "Njeri Wambugu" });

    expect(draft).toEqual({
      channel: "email",
      subject: "Your roof in Kilimani",
      body: "Hi Brian,\n\nThanks for getting in touch about the rusted sheets. ...\n\nNjeri Wambugu\nHalden Roofing & Exteriors",
      model: "scripted-model",
      attempts: 1,
    });
  });

  it("drafts a text message without a subject when there is only a phone number", async () => {
    const { draftReply, provider } = draftWith(
      JSON.stringify({ subject: "ignored", body: "Hello Brian, Njeri from Halden here." }),
    );

    const draft = await draftReply({ lead: buildLead({ email: null }), repName: "Njeri Wambugu" });

    expect(draft).toMatchObject({
      channel: "text_message",
      subject: null,
      body: "Hello Brian, Njeri from Halden here.\n\nNjeri Wambugu, Halden Roofing",
    });
    expect(provider.requests[0]?.messages.at(-1)?.content).toContain(
      "Write a text message from Njeri Wambugu.",
    );
  });

  it("describes the lead to the model, using the resolved area name", async () => {
    const { draftReply, provider } = draftWith(emailAnswer);
    const lead = buildLead({
      areaText: "kilimani, off argwings kodhek",
      area: { status: "in-area", name: "Kilimani", zone: "west", matchedBy: "within-address" },
      urgent: true,
    });

    await draftReply({ lead, repName: "Njeri Wambugu" });

    const prompt = provider.requests[0]?.messages.at(-1)?.content ?? "";
    expect(prompt).toContain("Place: Kilimani (in our service area)");
    expect(prompt).toContain("Service: roof repair");
    expect(prompt).toContain("Urgent: yes");
    expect(prompt).toContain(lead.message);
    expect(provider.requests[0]?.temperature).toBe(0.3);
  });

  it("tells the model when the place is outside the service area", async () => {
    const { draftReply, provider } = draftWith(emailAnswer);

    await draftReply({
      lead: buildLead({ areaText: "Thika", area: { status: "outside", name: "Thika" } }),
      repName: "Halima Abdi",
    });

    expect(provider.requests[0]?.messages.at(-1)?.content).toContain(
      "Place: Thika (outside our service area",
    );
  });

  it("says when the name is not known", async () => {
    const { draftReply, provider } = draftWith(emailAnswer);

    await draftReply({ lead: buildLead({ name: null }), repName: "Njeri Wambugu" });

    expect(provider.requests[0]?.messages.at(-1)?.content).toContain("Sender's name: not given");
  });
});
