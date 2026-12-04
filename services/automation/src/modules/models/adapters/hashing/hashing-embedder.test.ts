import { describe, expect, it } from "vitest";
import { embeddingDimensions } from "../../application/embedder.ts";
import { createHashingEmbedder, hashText } from "./hashing-embedder.ts";

function cosine(first: number[], second: number[]): number {
  return first.reduce((sum, value, index) => sum + value * (second[index] ?? 0), 0);
}

describe("hashing embedder", () => {
  it("answers one vector of length one per text, the same every time", async () => {
    const embedder = createHashingEmbedder();

    const [first, second] = await embedder.embed(
      ["Gutter cleaning", "Gutter cleaning"],
      "document",
    );

    expect(first).toHaveLength(embeddingDimensions);
    expect(Math.hypot(...(first ?? []))).toBeCloseTo(1, 10);
    expect(first).toEqual(second);
  });

  it("puts texts that share words closer than texts that do not", () => {
    const query = hashText("cleaning the gutters before the rains");

    expect(cosine(query, hashText("Why gutters need cleaning in March"))).toBeGreaterThan(
      cosine(query, hashText("Hiring a new site supervisor for Karen")),
    );
  });

  it("still gives a direction to text with no words", () => {
    expect(Math.hypot(...hashText("!!! ..."))).toBe(1);
  });
});
