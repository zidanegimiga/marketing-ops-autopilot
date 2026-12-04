import { describe, expect, it } from "vitest";
import { decodeRunCursor, encodeRunCursor } from "./run-cursor.ts";

describe("run cursor", () => {
  it("decodes what it encodes", () => {
    const cursor = {
      startedAt: new Date("2026-12-07T15:00:00.123Z"),
      id: "8a0f6a8e-2c4b-4c47-9f3e-6e1d2b7c9a10",
    };

    expect(decodeRunCursor(encodeRunCursor(cursor))).toEqual(cursor);
  });

  it.each([
    ["not base64 of a cursor", "hello"],
    ["no id", Buffer.from("2026-12-07T15:00:00.000Z|").toString("base64url")],
    ["a date that is not ISO", Buffer.from("7 December|run-1").toString("base64url")],
    ["extra parts", Buffer.from("2026-12-07T15:00:00.000Z|a|b").toString("base64url")],
  ])("refuses %s", (_case, text) => {
    expect(decodeRunCursor(text)).toBeUndefined();
  });
});
