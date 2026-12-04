import { describe, expect, it } from "vitest";
import { createFixedClock } from "../../../shared/clock.ts";
import { createHashingEmbedder } from "../../models/adapters/hashing/hashing-embedder.ts";
import type { Embedder } from "../../models/application/embedder.ts";
import { createInMemoryKnowledgeRepository } from "../adapters/in-memory/in-memory-knowledge-repository.ts";
import { post } from "../testing/knowledge-repository-contract.ts";
import { createKnowledgeBase } from "./knowledge-base.ts";

const clock = createFixedClock(new Date("2026-12-04T09:00:00.000Z"));

function recordingEmbedder(): Embedder & { calls: Array<{ texts: string[]; use: string }> } {
  const hashing = createHashingEmbedder();
  const calls: Array<{ texts: string[]; use: string }> = [];
  return {
    provider: "hashing",
    model: hashing.model,
    calls,
    async embed(texts, use) {
      calls.push({ texts: [...texts], use });
      return hashing.embed(texts, use);
    },
  };
}

describe("knowledge base", () => {
  it("embeds each chunk with its document's title in front", async () => {
    const embedder = recordingEmbedder();
    const knowledge = createKnowledgeBase({
      repository: createInMemoryKnowledgeRepository(),
      embedder,
      clock,
    });

    await expect(
      knowledge.add([
        { ...post("gutters", "Gutters before the rains"), body: "Clear them in February." },
      ]),
    ).resolves.toEqual({ documents: 1, chunks: 1 });

    expect(embedder.calls).toEqual([
      { texts: ["Gutters before the rains\n\nClear them in February."], use: "document" },
    ]);
  });

  it("finds documents by a query embedded as a query", async () => {
    const embedder = recordingEmbedder();
    const knowledge = createKnowledgeBase({
      repository: createInMemoryKnowledgeRepository(),
      embedder,
      clock,
    });
    await knowledge.add([
      {
        ...post("gutters", "Gutter cleaning"),
        body: "Blocked gutters overflow in the long rains.",
      },
      { ...post("hiring", "We are hiring"), body: "A site supervisor for jobs in Karen." },
    ]);

    const matches = await knowledge.search("gutters overflow", {
      kinds: ["approved_post"],
      limit: 1,
    });

    expect(matches.map((match) => match.document.id)).toEqual(["gutters"]);
    expect(embedder.calls.at(-1)).toEqual({ texts: ["gutters overflow"], use: "query" });
  });

  it("embeds a long document in batches", async () => {
    const embedder = recordingEmbedder();
    const knowledge = createKnowledgeBase({
      repository: createInMemoryKnowledgeRepository(),
      embedder,
      clock,
    });
    const paragraphs = Array.from(
      { length: 40 },
      (_value, index) => `${"word ".repeat(200)}${index}.`,
    );

    const added = await knowledge.add([{ ...post("guide"), body: paragraphs.join("\n\n") }]);

    expect(added.chunks).toBe(40);
    expect(embedder.calls.map((call) => call.texts.length)).toEqual([32, 8]);
  });
});
