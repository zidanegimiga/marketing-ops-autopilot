import { type Embedder, embeddingDimensions } from "../../application/embedder.ts";

// Words that say nothing about a topic.
const stopWords = new Set(
  "a an and are as at be but by for from has have how i if in into is it its of on or our so that the their them then there these they this to was we were what when which who will with you your".split(
    " ",
  ),
);

// No model at all: each word and each pair of neighbouring words is hashed to
// one of the 768 places, and the vector is scaled to length one. Texts that
// share words end up close; texts that only share meaning do not. It runs
// offline, gives the same vector every time, and is what tests use.
export function createHashingEmbedder(): Embedder {
  return {
    provider: "hashing",
    model: "hashing-768",
    async embed(texts) {
      return texts.map(hashText);
    },
  };
}

export function hashText(text: string): number[] {
  const vector = new Array<number>(embeddingDimensions).fill(0);
  const words = (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])
    .filter((word) => !stopWords.has(word))
    .map(stem);
  words.forEach((word, index) => {
    add(vector, word, 1);
    const next = words[index + 1];
    if (next !== undefined) {
      add(vector, `${word} ${next}`, 0.5);
    }
  });
  const length = Math.hypot(...vector);
  if (length === 0) {
    // Text with no words still needs a direction, or distances are undefined.
    vector[0] = 1;
    return vector;
  }
  return vector.map((value) => value / length);
}

// "gutters" and "gutter", "cleaning" and "clean" count as the same word.
function stem(word: string): string {
  for (const ending of ["ing", "ed", "es", "s"]) {
    if (word.endsWith(ending) && word.length - ending.length >= 4) {
      return word.slice(0, -ending.length);
    }
  }
  return word;
}

function add(vector: number[], feature: string, weight: number): void {
  const hash = fnv1a(feature);
  const place = hash % embeddingDimensions;
  // A second bit picks the sign, so unrelated features cancel out on average.
  const sign = (hash >>> 16) & 1 ? 1 : -1;
  vector[place] = (vector[place] ?? 0) + sign * weight;
}

function fnv1a(text: string): number {
  let hash = 0x811c9dc5;
  for (const character of text) {
    hash ^= character.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}
