import { describe, expect, it } from "vitest";
import { buildLead } from "../testing/build-lead.ts";
import { buildLeadAlert, dealTitle } from "./lead-alert.ts";

const southB = { status: "in-area", name: "South B", zone: "south", matchedBy: "name" } as const;

const lead = buildLead({
  name: "Achieng Otieno",
  email: null,
  phone: "+254712000431",
  areaText: "South B",
  area: southB,
  service: "storm_damage",
  urgent: true,
  message: "Water is coming into the bedroom.",
});

const details = {
  lead,
  score: {
    strategy: "weighted",
    points: 85,
    grade: "hot",
    reasons: ["urgent +25", "phone number given +15"],
  },
  assignment: {
    strategy: "territory",
    repId: "collins-odhiambo",
    repName: "Collins Odhiambo",
    reason: "south territory",
  },
  draft: {
    channel: "text_message",
    subject: null,
    body: "Hello Achieng, Collins will call you today.\n\nCollins Odhiambo, Halden Roofing",
    model: "scripted-model",
    attempts: 1,
  },
  dealUrl: "https://app.hubspot.com/contacts/1234567/record/0-3/3001",
} as const;

describe("buildLeadAlert", () => {
  it("shows the lead, the score, the rep, the draft and the deal link", () => {
    expect(buildLeadAlert(details)).toEqual({
      summary: "Hot lead: storm damage in South B, for Collins Odhiambo",
      headline: "Hot lead: storm damage in South B",
      fields: [
        { label: "Name", value: "Achieng Otieno" },
        { label: "Phone", value: "+254712000431" },
        { label: "Email", value: "Not given" },
        { label: "For", value: "Collins Odhiambo (south territory)" },
        { label: "Score", value: "85 (hot)" },
        { label: "Source", value: "website form" },
      ],
      sections: [
        { title: "Their message", text: "Water is coming into the bedroom.", quoted: true },
        { title: "Why this grade", text: "- urgent +25\n- phone number given +15" },
        {
          title: "Drafted text message",
          text: "Hello Achieng, Collins will call you today.\n\nCollins Odhiambo, Halden Roofing",
          quoted: true,
        },
      ],
      links: [
        {
          label: "Open the deal in HubSpot",
          url: "https://app.hubspot.com/contacts/1234567/record/0-3/3001",
        },
      ],
    });
  });

  it("puts the subject above an email draft and lists anything to check", () => {
    const alert = buildLeadAlert({
      ...details,
      lead: { ...lead, flags: ["email_unreadable"] },
      draft: { ...details.draft, channel: "email", subject: "Your roof in South B" },
      dealUrl: null,
    });

    expect(alert.sections).toContainEqual({ title: "Check", text: "- email unreadable" });
    expect(alert.sections.at(-1)).toMatchObject({
      title: "Drafted email",
      text: expect.stringMatching(/^Subject: Your roof in South B\n\n/),
    });
    expect(alert.links).toEqual([]);
  });
});

describe("dealTitle", () => {
  it("names the service, the place and the sender", () => {
    expect(dealTitle(lead)).toBe("Storm damage, South B: Achieng Otieno");
  });

  it("falls back to the phone number when there is no name", () => {
    expect(dealTitle({ ...lead, name: null, area: null })).toBe(
      "Storm damage, an unknown area: +254712000431",
    );
  });
});
