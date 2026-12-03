import { describe, expect, it } from "vitest";
import { normaliseEmail, normaliseKenyanPhone } from "./contact-details.ts";

describe("normaliseKenyanPhone", () => {
  it.each([
    ["0712 000 431", "+254712000431"],
    ["+254 712 000 431", "+254712000431"],
    ["254712000431", "+254712000431"],
    ["712-000-431", "+254712000431"],
    ["(0712) 000.431", "+254712000431"],
    ["0110 000 204", "+254110000204"],
  ])("reads %s as %s", (raw, expected) => {
    expect(normaliseKenyanPhone(raw)).toBe(expected);
  });

  it.each(["0712 000 43", "0712 000 4310", "020 000 4310", "+1 303 555 0142", "call me", ""])(
    "rejects %j",
    (raw) => {
      expect(normaliseKenyanPhone(raw)).toBeNull();
    },
  );
});

describe("normaliseEmail", () => {
  it("trims and lower-cases the address", () => {
    expect(normaliseEmail("  Brian.Mwangi@Example.com ")).toBe("brian.mwangi@example.com");
  });

  it("drops angle brackets copied from a mail client", () => {
    expect(normaliseEmail("<wambui.k@example.com>")).toBe("wambui.k@example.com");
  });

  it.each(["brian.mwangi", "brian@", "brian@example", "brian mwangi@example.com", ""])(
    "rejects %j",
    (raw) => {
      expect(normaliseEmail(raw)).toBeNull();
    },
  );
});
