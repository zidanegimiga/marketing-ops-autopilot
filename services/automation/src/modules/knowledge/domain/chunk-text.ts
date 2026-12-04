export const maxChunkCharacters = 1200;

// Cuts text at paragraph breaks into chunks of at most maxCharacters, a long
// paragraph at sentence ends, and a sentence longer than that at the limit.
// Short text, such as a post, stays one chunk.
export function chunkText(text: string, maxCharacters = maxChunkCharacters): string[] {
  const pieces = text
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph !== "")
    .flatMap((paragraph) =>
      paragraph.length <= maxCharacters ? [paragraph] : sentences(paragraph, maxCharacters),
    );

  const chunks: string[] = [];
  let current = "";
  for (const piece of pieces) {
    const joined = current === "" ? piece : `${current}\n\n${piece}`;
    if (joined.length <= maxCharacters) {
      current = joined;
    } else {
      chunks.push(current);
      current = piece;
    }
  }
  if (current !== "") {
    chunks.push(current);
  }
  return chunks;
}

function sentences(paragraph: string, maxCharacters: number): string[] {
  const parts = paragraph.match(/[^.!?]+[.!?]+["')\]]*\s*|[^.!?]+$/g) ?? [paragraph];
  const pieces: string[] = [];
  let current = "";
  for (const part of parts.flatMap((sentence) => hardCut(sentence.trim(), maxCharacters))) {
    const joined = current === "" ? part : `${current} ${part}`;
    if (joined.length <= maxCharacters) {
      current = joined;
    } else {
      pieces.push(current);
      current = part;
    }
  }
  if (current !== "") {
    pieces.push(current);
  }
  return pieces;
}

function hardCut(sentence: string, maxCharacters: number): string[] {
  const cuts: string[] = [];
  for (let start = 0; start < sentence.length; start += maxCharacters) {
    cuts.push(sentence.slice(start, start + maxCharacters));
  }
  return cuts;
}
