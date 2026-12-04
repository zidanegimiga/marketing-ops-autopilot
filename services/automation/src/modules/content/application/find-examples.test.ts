import { describe, expect, it } from "vitest";
import type { KnowledgeMatch } from "../../knowledge/application/knowledge-repository.ts";
import { sampleSource } from "../testing/sample-content.ts";
import { createFindExamples } from "./find-examples.ts";

function match(id: string, channel: string, topic: string): KnowledgeMatch {
  return {
    document: {
      id,
      kind: "approved_post",
      title: `${id} title`,
      body: `${id} body`,
      metadata: { channel, topic, approvedOn: "2026-10-01" },
    },
    chunk: `${id} body`,
    distance: 0.2,
  };
}

const matches = [
  match("gutter-guards", "linkedin", "gutters"),
  match("storm-check", "email", "storm damage"),
  match("long-rains", "linkedin", "gutters"),
  match("valley-leak", "linkedin", "repairs"),
  match("downpipes", "newsletter", "gutters"),
];

describe("find examples", () => {
  it("searches approved posts with the title and the start of the body", async () => {
    const searches: Array<{ query: string; kinds: readonly string[]; limit: number }> = [];
    const findExamples = createFindExamples({
      async search(query, options) {
        searches.push({ query, ...options });
        return [];
      },
    });

    await findExamples({ ...sampleSource, body: `${sampleSource.body} ${"x".repeat(3000)}` });

    expect(searches).toEqual([
      {
        query: expect.stringMatching(/^Sizing gutters for the long rains\n\nMost gutters/),
        kinds: ["approved_post"],
        limit: 12,
      },
    ]);
    expect(searches[0]?.query.length).toBe("Sizing gutters for the long rains\n\n".length + 1500);
  });

  it("keeps the closest examples for each channel", async () => {
    const findExamples = createFindExamples({ search: async () => matches });

    const examples = await findExamples(sampleSource);

    expect(examples.byChannel.linkedin.map(({ id }) => id)).toEqual([
      "gutter-guards",
      "long-rains",
    ]);
    expect(examples.byChannel.newsletter.map(({ id }) => id)).toEqual(["downpipes"]);
    expect(examples.byChannel.email).toEqual([
      { id: "storm-check", title: "storm-check title", body: "storm-check body" },
    ]);
  });

  it("takes the source's topic, or else the closest example's", async () => {
    const findExamples = createFindExamples({ search: async () => matches.slice(1) });
    const { topic: _topic, ...withoutTopic } = sampleSource;

    expect((await findExamples(sampleSource)).topic).toBe("gutters");
    expect((await findExamples(withoutTopic)).topic).toBe("storm damage");
    expect((await createFindExamples({ search: async () => [] })(withoutTopic)).topic).toBeNull();
  });
});
