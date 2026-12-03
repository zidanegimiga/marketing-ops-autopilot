import { describe, expect, it } from "vitest";
import { idempotencyKeyFor } from "./idempotency-key.ts";

describe("idempotencyKeyFor", () => {
  it("is the same for the same run and step", () => {
    expect(idempotencyKeyFor("run-1", "create-contact")).toBe(
      idempotencyKeyFor("run-1", "create-contact"),
    );
  });

  it("differs between steps of one run", () => {
    expect(idempotencyKeyFor("run-1", "create-contact")).not.toBe(
      idempotencyKeyFor("run-1", "create-deal"),
    );
  });
});
