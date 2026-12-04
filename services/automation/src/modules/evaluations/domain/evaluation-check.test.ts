import { describe, expect, it } from "vitest";
import { applyCheck, evaluationCheckSchema } from "./evaluation-check.ts";

const output = {
  name: "Achieng Otieno",
  phone: "0712 000 431",
  email: null,
  urgent: true,
  location: { area: "Kilimani" },
};

describe("applyCheck", () => {
  it("passes an equals check on the exact value", () => {
    expect(applyCheck({ field: "urgent", equals: true }, output)).toEqual({
      field: "urgent",
      passed: true,
      expected: "equals true",
      actual: true,
    });
  });

  it("fails an equals check on a different value", () => {
    expect(applyCheck({ field: "name", equals: "Achieng" }, output)).toMatchObject({
      passed: false,
      actual: "Achieng Otieno",
    });
  });

  it("matches patterns without regard to case", () => {
    expect(applyCheck({ field: "location.area", matches: "^kilimani$" }, output).passed).toBe(true);
  });

  it("passes notMatches when the pattern is absent, ignoring case", () => {
    expect(applyCheck({ field: "name", notMatches: "kamau" }, output)).toEqual({
      field: "name",
      passed: true,
      expected: "does not match /kamau/i",
      actual: "Achieng Otieno",
    });
    expect(applyCheck({ field: "name", notMatches: "OTIENO" }, output).passed).toBe(false);
  });

  it("fails notMatches on a missing field, so a typo in the field name cannot pass", () => {
    expect(applyCheck({ field: "nmae", notMatches: "x" }, output).passed).toBe(false);
  });

  it("fails a pattern check on a value that is not text", () => {
    expect(applyCheck({ field: "urgent", matches: "true" }, output).passed).toBe(false);
  });

  it("passes isNull only for null, not for a missing field", () => {
    expect(applyCheck({ field: "email", isNull: true }, output).passed).toBe(true);
    expect(applyCheck({ field: "company", isNull: true }, output)).toMatchObject({
      passed: false,
      actual: undefined,
    });
  });

  it("reports a missing nested field as undefined", () => {
    expect(applyCheck({ field: "location.town.name", equals: "x" }, output).actual).toBe(undefined);
  });
});

describe("evaluationCheckSchema", () => {
  it("rejects a check that mixes two kinds", () => {
    const result = evaluationCheckSchema.safeParse({ field: "name", equals: "a", matches: "a" });

    expect(result.success).toBe(false);
  });
});
