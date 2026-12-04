import { describe, expect, it } from "vitest";
import { replyText, sampleEmail, sampleReview, sampleSources } from "../testing/sample-feedback.ts";
import { checkReply } from "./reply-checks.ts";

const review = { item: sampleReview, sources: sampleSources };

describe("support reply checks", () => {
  it("passes a plain reply that cites an offered source and uses its figures", () => {
    const body = replyText(
      60,
      "The repair has a 2 year warranty and we will inspect within 48 hours.",
    );

    expect(checkReply({ body, cited: [1] }, review)).toEqual([]);
  });

  it("names length, citation and figure problems", () => {
    expect(checkReply({ body: "We are sorry. It costs KES 4,000.", cited: [3] }, review)).toEqual([
      "the reply has 7 words; it needs 40 to 160",
      "it cites source 3, which was not offered; cite only the numbered sources",
      `"4,000" is not in a cited source or the customer's message; use only those figures`,
    ]);
    expect(checkReply({ body: replyText(60), cited: [] }, review)).toEqual([
      "it cites no source; name the sources the reply relies on",
    ]);
  });

  it("allows figures from the customer's own message", () => {
    const body = replyText(60, "We will check the KES 2,500 fee on your invoice today.");

    expect(checkReply({ body, cited: [1] }, { item: sampleEmail, sources: sampleSources })).toEqual(
      [],
    );
  });

  it("allows a money promise only when a cited source makes it", () => {
    const body = replyText(60, "Your deposit will be refunded in full.");

    expect(checkReply({ body, cited: [2] }, review)).toEqual([]);
    expect(checkReply({ body, cited: [1] }, review)).toEqual([
      'it says "refunded", which no cited source covers; do not promise money in a first reply',
    ]);
  });

  it("keeps the customer's contact details out of a public reply", () => {
    const item = {
      ...sampleReview,
      customer: { name: "Grace Wairimu", email: "grace@example.com", phone: "0712 000 431" },
    };
    const body = replyText(60, "We will call you on 0712 000 431 or write to grace@example.com.");

    expect(checkReply({ body, cited: [1] }, { item, sources: sampleSources })).toEqual([
      "it repeats the customer's email in a public reply; leave it out",
      "it repeats the customer's phone number in a public reply; leave it out",
    ]);
  });

  it("names placeholders, links, punctuation and hype", () => {
    const body = replyText(
      60,
      "Hello [name]! See halden.example/warranty, our service is unbeatable.",
    );

    expect(checkReply({ body, cited: [1] }, review)).toEqual([
      "it links to halden.example/warranty; leave links out",
      "it has the placeholder [name]; write the real words",
      "it uses an exclamation mark",
      'it says "unbeatable", which is hype',
    ]);
  });
});
