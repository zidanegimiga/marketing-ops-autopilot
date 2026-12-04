import { describe, expect, it } from "vitest";
import { createFixedClock } from "../../../shared/clock.ts";
import { createHashingEmbedder } from "../../models/adapters/hashing/hashing-embedder.ts";
import { createInMemoryKnowledgeRepository } from "../adapters/in-memory/in-memory-knowledge-repository.ts";
import { post } from "../testing/knowledge-repository-contract.ts";
import { createKnowledgeBase } from "./knowledge-base.ts";
import { createKnowledgeRetrievalEvaluation } from "./knowledge-retrieval-evaluation.ts";

describe("knowledge retrieval evaluation", () => {
  it("indexes the posts once and answers the closest three", async () => {
    const repository = createInMemoryKnowledgeRepository();
    let saves = 0;
    const counting = {
      ...repository,
      save: async (...args: Parameters<typeof repository.save>) => {
        saves += 1;
        return repository.save(...args);
      },
    };
    const embedder = createHashingEmbedder();
    const evaluation = createKnowledgeRetrievalEvaluation(
      createKnowledgeBase({
        repository: counting,
        embedder,
        clock: createFixedClock(new Date("2026-12-04T09:00:00.000Z")),
      }),
      ["gutters", "ridge", "hiring", "solar"].map((id) => ({
        ...post(id, `${id} post`),
        body: `All about ${id}.`,
      })),
      embedder.model,
    );

    const first = await evaluation.run("gutters");
    await evaluation.run("solar");

    expect(first).toEqual({
      output: { top: expect.stringMatching(/^gutters \S+ \S+$/), first: "gutters" },
      attempts: 1,
    });
    expect(saves).toBe(4);
    expect(evaluation.model).toBe("hashing-768");
  });
});
