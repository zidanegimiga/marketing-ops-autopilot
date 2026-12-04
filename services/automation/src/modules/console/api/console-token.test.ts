import { describe, expect, it } from "vitest";
import { bearerTokenMatches } from "./console-token.ts";

const token = "test-console-token-0123456789abcdef";

describe("bearerTokenMatches", () => {
  it("accepts the token as a bearer token", () => {
    expect(bearerTokenMatches(`Bearer ${token}`, token)).toBe(true);
  });

  it.each([
    ["no header", undefined],
    ["an empty header", ""],
    ["another token", "Bearer test-console-token-0123456789abcdeX"],
    ["a prefix of the token", `Bearer ${token.slice(0, 10)}`],
    ["another scheme", `Basic ${token}`],
    ["the bare token", token],
  ])("refuses %s", (_case, header) => {
    expect(bearerTokenMatches(header, token)).toBe(false);
  });
});
