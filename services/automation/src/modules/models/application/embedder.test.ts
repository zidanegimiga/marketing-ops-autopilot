import { describe, expect, it } from "vitest";
import { checkEmbeddings, embeddingDimensions } from "./embedder.ts";

const vector = (size = embeddingDimensions) => Array.from({ length: size }, () => 0.1);

describe("checkEmbeddings", () => {
  it("passes one vector per text in the stored size", () => {
    expect(checkEmbeddings([vector(), vector()], 2, "nomic-embed-text")).toHaveLength(2);
  });

  it("refuses for good a model that answers another size", () => {
    expect(() => checkEmbeddings([vector(384)], 1, "all-minilm")).toThrow(
      "all-minilm gives 384 dimensions; the knowledge base stores 768",
    );
  });

  it("refuses an answer with a vector missing", () => {
    expect(() => checkEmbeddings([vector()], 2, "nomic-embed-text")).toThrow(
      "nomic-embed-text answered 1 embeddings for 2 texts",
    );
  });
});
