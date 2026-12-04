import { describe, expect, it } from "vitest";
import type { KnowledgeBase } from "../../knowledge/application/knowledge-base.ts";
import { sampleEmail } from "../testing/sample-feedback.ts";
import { createFindSupportSources } from "./find-support-sources.ts";

describe("find support sources", () => {
  it("searches policies, FAQs and past replies with the message and numbers the matches", async () => {
    const searches: Array<{ query: string; kinds: readonly string[]; limit: number }> = [];
    const knowledge: Pick<KnowledgeBase, "search"> = {
      async search(query, { kinds, limit }) {
        searches.push({ query, kinds, limit });
        return [
          {
            document: {
              id: "call-out-fee",
              kind: "policy",
              title: "Call-out fee",
              body: "A site visit costs KES 2,500.",
              metadata: { topic: "pricing" },
            },
            chunk: "Call-out fee",
            distance: 0.2,
          },
        ];
      },
    };

    const sources = await createFindSupportSources(knowledge)(sampleEmail);

    expect(sources).toEqual([
      {
        number: 1,
        id: "call-out-fee",
        kind: "policy",
        title: "Call-out fee",
        body: "A site visit costs KES 2,500.",
      },
    ]);
    expect(searches).toEqual([
      {
        query: `Invoice question\n${sampleEmail.text}`,
        kinds: ["policy", "faq", "past_reply"],
        limit: 4,
      },
    ]);
  });
});
