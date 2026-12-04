import { describe, expect, it } from "vitest";
import { chunkText } from "./chunk-text.ts";

describe("chunkText", () => {
  it("keeps a short post as one chunk", () => {
    expect(chunkText("Clear your gutters.\n\nThe long rains start in March.")).toEqual([
      "Clear your gutters.\n\nThe long rains start in March.",
    ]);
  });

  it("cuts at paragraph breaks, keeping paragraphs whole", () => {
    const paragraph = (letter: string) => `${letter.repeat(30)}.`;

    expect(chunkText([paragraph("a"), paragraph("b"), paragraph("c")].join("\n\n"), 70)).toEqual([
      `${paragraph("a")}\n\n${paragraph("b")}`,
      paragraph("c"),
    ]);
  });

  it("cuts a long paragraph at sentence ends", () => {
    const text = "First sentence here. Second sentence here. Third sentence here.";

    expect(chunkText(text, 45)).toEqual([
      "First sentence here. Second sentence here.",
      "Third sentence here.",
    ]);
  });

  it("cuts a sentence with no end at the limit, and keeps no chunk over it", () => {
    const chunks = chunkText("x".repeat(250), 100);

    expect(chunks.map((chunk) => chunk.length)).toEqual([100, 100, 50]);
  });

  it("gives nothing for blank text", () => {
    expect(chunkText("  \n\n  ")).toEqual([]);
  });
});
