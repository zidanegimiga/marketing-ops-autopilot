import { describe, expect, it } from "vitest";
import {
  comparableAddress,
  containsPhrase,
  countWords,
  figuresNotIn,
  hypeIn,
  linksIn,
  placeholdersIn,
  punctuationProblems,
} from "./plain-text.ts";

describe("plain text checks", () => {
  it("counts words separated by any space", () => {
    expect(countWords("  Most homes\nneed  125 mm gutters. ")).toBe(6);
  });

  it("finds figures the known text does not give, ignoring separators and links", () => {
    expect(
      figuresNotIn(
        "It costs KES 2500, about 30% less. See halden.example/blog/2026/gutters.",
        "A visit costs KES 2,500.",
      ),
    ).toEqual(["30"]);
  });

  it("finds links however they are written, and compares them as one address", () => {
    expect(
      linksIn("Read https://halden.example/a/, www.halden.example/b or halden.example/c."),
    ).toEqual(["https://halden.example/a/", "www.halden.example/b", "halden.example/c"]);
    expect(comparableAddress("https://www.Halden.example/A/")).toBe(
      comparableAddress("halden.example/A"),
    );
  });

  it("finds placeholders but not links in square brackets", () => {
    expect(placeholdersIn("Hello [name], see [https://halden.example/a] or {{link}}.")).toEqual([
      "[name]",
      "{{link}}",
    ]);
  });

  it("names punctuation, emoji and hype problems", () => {
    expect(punctuationProblems(`Great news! ${String.fromCodePoint(0x1f600)}`)).toEqual([
      "it uses an exclamation mark",
      "it uses an emoji",
    ]);
    expect(hypeIn("Simply the best in Nairobi, a real game changer.")).toEqual([
      "game changer",
      "best in nairobi",
    ]);
  });

  it("matches a phrase only as whole words", () => {
    expect(containsPhrase("We will refund the deposit.", "refund")).toBe(true);
    expect(containsPhrase("A refundable deposit.", "refund")).toBe(false);
  });
});
