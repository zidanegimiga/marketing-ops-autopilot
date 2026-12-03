import { describe, expect, it } from "vitest";
import { classifyFailure, StepFailure, transientFailure } from "./step-failure.ts";

describe("classifyFailure", () => {
  it("keeps the kind an adapter gave", () => {
    const failure = transientFailure("rate limited");

    expect(classifyFailure(failure)).toBe(failure);
  });

  it("treats an unclassified error as permanent and keeps its message", () => {
    const failure = classifyFailure(new TypeError("cannot read property 'email'"));

    expect(failure).toBeInstanceOf(StepFailure);
    expect(failure.kind).toBe("permanent");
    expect(failure.message).toBe("cannot read property 'email'");
  });

  it("handles values that are not errors", () => {
    expect(classifyFailure("socket closed").message).toBe("unknown failure");
  });
});
