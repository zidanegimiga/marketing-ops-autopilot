import type { RunCursor } from "../../runs/application/run-repository.ts";

// The cursor travels as one opaque URL-safe string: the start time and id of
// the last run on the page.
export function encodeRunCursor(cursor: RunCursor): string {
  return Buffer.from(`${cursor.startedAt.toISOString()}|${cursor.id}`).toString("base64url");
}

export function decodeRunCursor(text: string): RunCursor | undefined {
  const [startedAt, id, ...rest] = Buffer.from(text, "base64url").toString("utf8").split("|");
  if (startedAt === undefined || id === undefined || id === "" || rest.length > 0) {
    return undefined;
  }
  const date = new Date(startedAt);
  return Number.isNaN(date.getTime()) || date.toISOString() !== startedAt
    ? undefined
    : { startedAt: date, id };
}
