import { describe, expect, it } from "vitest";
import { sampleEmail, sampleReview } from "../testing/sample-feedback.ts";
import { feedbackAlert } from "./feedback-alert.ts";

const classification = {
  sentiment: "negative" as const,
  topic: "leak_after_work" as const,
  urgent: false,
  summary: "Ceiling wet again two months after a repair.",
};

const drafted = {
  status: "drafted" as const,
  body: "Thank you for telling us.\n\nThe Halden team",
  sources: [
    { id: "workmanship-warranty", kind: "policy" as const, title: "Workmanship warranty" },
    { id: "reply-leak", kind: "past_reply" as const, title: "Reply to a leak" },
  ],
};

const base = {
  feedbackId: "run-12",
  item: sampleReview,
  classification,
  corrections: [],
  reply: drafted,
  customer: undefined,
  timeZone: "Africa/Nairobi",
};

describe("feedback alert", () => {
  it("shows a review with its reading, the draft and the sources behind it", () => {
    const message = feedbackAlert(base);

    expect(message).toEqual({
      summary: "Negative Google review, 2 stars: Ceiling wet again two months after a repair.",
      headline: "Negative Google review, 2 stars",
      fields: [
        { label: "Customer", value: "Grace Wairimu" },
        { label: "Topic", value: "Leak after work" },
        { label: "Received", value: "Monday 7 December at 11:00" },
      ],
      sections: [
        { text: "Ceiling wet again two months after a repair." },
        { text: sampleReview.text, quoted: true },
        {
          title: "In HubSpot",
          text: "No email or phone to look up; search HubSpot by name if needed.",
        },
        { title: "Drafted public reply", text: drafted.body, quoted: true },
        { text: "Based on: Workmanship warranty (policy), Reply to a leak (past reply)." },
      ],
      links: [{ label: "Open the review", url: "https://reviews.example/halden/41" }],
      actions: [
        {
          kind: "button",
          actionId: "mark-feedback-replied",
          label: "Mark as replied",
          value: "run-12",
        },
      ],
    });
  });

  it("shows an urgent email with the customer's deals and a withheld draft", () => {
    const message = feedbackAlert({
      ...base,
      item: sampleEmail,
      classification: { ...classification, urgent: true, topic: "pricing" },
      corrections: ["urgent is negative"],
      reply: { status: "withheld", problems: ["the reply has 7 words; it needs 40 to 160"] },
      customer: {
        contactId: "501",
        name: "Daniel Kiprop",
        url: "https://app.hubspot.com/contacts/1/record/0-1/501",
        deals: [
          {
            name: "Reroof, Karen",
            stage: "Closed won",
            amount: "480000",
            createdOn: "2026-08-02",
            closedOn: "2026-09-14",
          },
          { name: "Gutters", stage: "Open", amount: null, createdOn: null, closedOn: null },
        ],
      },
    });

    expect(message.headline).toBe("Urgent: Support email: Invoice question");
    expect(message.sections.slice(2)).toEqual([
      { text: "Read as negative because urgent is negative." },
      {
        title: "In HubSpot",
        text: "Daniel Kiprop, 2 deals:\n- Reroof, Karen: Closed won, KES 480,000, closed 2026-09-14\n- Gutters: Open",
      },
      {
        title: "No reply drafted",
        text: "The draft did not pass the checks, so it needs writing by hand:\n- the reply has 7 words; it needs 40 to 160",
      },
    ]);
    expect(message.links).toEqual([
      { label: "Open in HubSpot", url: "https://app.hubspot.com/contacts/1/record/0-1/501" },
    ]);
  });

  it("says when nobody in HubSpot has the customer's email", () => {
    const message = feedbackAlert({ ...base, item: sampleEmail, customer: null });

    expect(message.sections).toContainEqual({
      title: "In HubSpot",
      text: "No contact with daniel.kiprop@example.com.",
    });
    expect(message.sections).toContainEqual(
      expect.objectContaining({ title: "Drafted email reply" }),
    );
  });
});
