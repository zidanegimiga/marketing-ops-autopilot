import type { ContentSource } from "../domain/content-source.ts";

export const sampleSource: ContentSource = {
  kind: "blog_post",
  title: "Sizing gutters for the long rains",
  body: [
    "Most gutters in Nairobi are too small for the storms we now get in April and May.",
    "A standard 100 mm gutter overflows within minutes on a large iron sheet roof, and the water runs down the walls and into the foundations.",
    "For most homes we now fit 125 mm gutters with a downpipe at each end, and we check the fall so water never sits in the middle.",
  ].join(" "),
  url: "https://halden.example/blog/gutter-sizing",
  topic: "gutters",
};

// A body of plain words that passes every check for the given count.
export function plainBody(words: number, lastSentence = "Book a check before the rains."): string {
  const filler = Array.from(
    { length: Math.max(words - countOf(lastSentence), 0) },
    () => "gutters",
  );
  return `${filler.join(" ")} ${lastSentence}`.trim();
}

function countOf(text: string): number {
  return text.split(/\s+/).filter((word) => word !== "").length;
}
