import { describe, expect, it } from "vitest";
import { scoreEvaluation } from "./evaluation-score.ts";

const pass = { passed: true };
const fail = { passed: false };

describe("scoreEvaluation", () => {
  it("passes when the share of passing cases reaches the threshold", () => {
    expect(scoreEvaluation([pass, pass, pass, pass, fail], 0.8)).toEqual({
      passedCases: 4,
      totalCases: 5,
      share: 0.8,
      threshold: 0.8,
      passed: true,
    });
  });

  it("fails just below the threshold", () => {
    expect(scoreEvaluation([pass, pass, pass, fail, fail], 0.8).passed).toBe(false);
  });

  it("never passes without cases", () => {
    expect(scoreEvaluation([], 0)).toMatchObject({ share: 0, passed: false });
  });
});
