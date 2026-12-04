import { beforeEach, describe, expect, it } from "vitest";
import { embeddingDimensions } from "../../models/application/embedder.ts";
import type { KnowledgeRepository } from "../application/knowledge-repository.ts";
import type { KnowledgeDocument } from "../domain/knowledge-document.ts";

// A vector pointing mostly along one axis, so distances are easy to reason
// about: the same axis is close, another axis is far.
export function axis(place: number, blur = 0): number[] {
  return Array.from({ length: embeddingDimensions }, (_value, index) =>
    index === place ? 1 : index === place + 1 ? blur : 0,
  );
}

export function post(id: string, title = id): KnowledgeDocument {
  return {
    id,
    kind: "approved_post",
    title,
    body: `${title}. A short approved post.`,
    metadata: { channel: "linkedin", topic: "gutters" },
  };
}

const model = "test-embedder";
const savedAt = new Date("2026-12-04T09:00:00.000Z");
const search = { embeddingModel: model, kinds: ["approved_post"] as const, limit: 5 };

export function describeKnowledgeRepositoryContract(
  adapterName: string,
  createRepository: () => Promise<KnowledgeRepository>,
): void {
  describe(`${adapterName} knowledge repository`, () => {
    let repository: KnowledgeRepository;

    beforeEach(async () => {
      repository = await createRepository();
    });

    it("finds the closest documents first, each with its closest chunk", async () => {
      await repository.save(
        post("gutters"),
        model,
        [
          { content: "far chunk", embedding: axis(9) },
          { content: "near chunk", embedding: axis(1) },
        ],
        savedAt,
      );
      await repository.save(
        post("ridge"),
        model,
        [{ content: "ridge", embedding: axis(1, 2) }],
        savedAt,
      );
      await repository.save(
        post("hiring"),
        model,
        [{ content: "hiring", embedding: axis(5) }],
        savedAt,
      );

      const matches = await repository.search(axis(1), search);

      expect(matches.map(({ document, chunk }) => `${document.id}: ${chunk}`)).toEqual([
        "gutters: near chunk",
        "ridge: ridge",
        "hiring: hiring",
      ]);
      expect(matches[0]?.distance).toBeCloseTo(0, 6);
      expect(matches[0]?.document).toEqual(post("gutters"));
      expect(matches[2]?.distance).toBeCloseTo(1, 6);
    });

    it("keeps to the limit", async () => {
      for (const id of ["a", "b", "c"]) {
        await repository.save(post(id), model, [{ content: id, embedding: axis(1) }], savedAt);
      }

      await expect(repository.search(axis(1), { ...search, limit: 2 })).resolves.toHaveLength(2);
    });

    it("never compares vectors from another embedding model", async () => {
      await repository.save(
        post("gutters"),
        "other-model",
        [{ content: "x", embedding: axis(1) }],
        savedAt,
      );

      await expect(repository.search(axis(1), search)).resolves.toEqual([]);
    });

    it("replaces a document and all its chunks when it is saved again", async () => {
      await repository.save(
        post("gutters"),
        model,
        [
          { content: "old one", embedding: axis(1) },
          { content: "old two", embedding: axis(2) },
        ],
        savedAt,
      );
      await repository.save(
        post("gutters", "Gutters, rewritten"),
        model,
        [{ content: "new", embedding: axis(3) }],
        savedAt,
      );

      const matches = await repository.search(axis(1), search);

      expect(matches.map(({ document, chunk }) => [document.title, chunk])).toEqual([
        ["Gutters, rewritten", "new"],
      ]);
    });
  });
}
