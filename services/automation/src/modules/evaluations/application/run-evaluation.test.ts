import { describe, expect, it } from "vitest";
import { z } from "zod";
import type { Clock } from "../../../shared/clock.ts";
import { permanentFailure, transientFailure } from "../../runs/domain/step-failure.ts";
import type { EvaluationDefinition } from "./evaluation-definition.ts";
import { type EvaluationFixture, evaluationFixtureSchema } from "./evaluation-fixture.ts";
import { formatEvaluationReport } from "./format-evaluation-report.ts";
import { InvalidFixtureError, runEvaluation } from "./run-evaluation.ts";

// Moves forward two seconds every time it is read, so each case takes 2s.
function createSteppingClock(): Clock {
  let milliseconds = Date.parse("2026-12-03T08:00:00Z");
  return {
    now: () => {
      const current = new Date(milliseconds);
      milliseconds += 2000;
      return current;
    },
  };
}

// Answers with the area named after "in", or fails as the input asks.
const areaDefinition: EvaluationDefinition<string> = {
  name: "area",
  inputSchema: z.string(),
  async run(input) {
    if (input === "broken") {
      throw permanentFailure("model did not return valid JSON after 2 attempts");
    }
    if (input === "offline") {
      throw transientFailure("Ollama is not reachable at http://127.0.0.1:11434");
    }
    return { output: { area: input.split(" in ")[1] ?? null }, attempts: 1 };
  },
};

const fixture: EvaluationFixture = {
  evaluation: "area",
  threshold: 0.5,
  cases: [
    { id: "named-area", input: "leak in Karen", checks: [{ field: "area", equals: "Karen" }] },
    {
      id: "wrong-area",
      input: "leak in Runda",
      checks: [{ field: "area", equals: "Lavington" }],
    },
    { id: "broken-answer", input: "broken", checks: [{ field: "area", isNull: true }] },
  ],
};

const dependencies = () => ({ clock: createSteppingClock(), model: "qwen2.5:7b" });

describe("runEvaluation", () => {
  it("checks every case and scores the evaluation", async () => {
    const report = await runEvaluation(areaDefinition, fixture, dependencies());

    expect(report.cases.map(({ id, passed }) => ({ id, passed }))).toEqual([
      { id: "named-area", passed: true },
      { id: "wrong-area", passed: false },
      { id: "broken-answer", passed: false },
    ]);
    expect(report.score).toMatchObject({ passedCases: 1, totalCases: 3, passed: false });
    expect(report.cases[0]).toMatchObject({ attempts: 1, milliseconds: 2000 });
  });

  it("records a permanent failure as a failed case with its message", async () => {
    const report = await runEvaluation(areaDefinition, fixture, dependencies());

    expect(report.cases[2]).toMatchObject({
      attempts: 0,
      checks: [],
      error: "model did not return valid JSON after 2 attempts",
    });
  });

  it("stops on a transient failure", async () => {
    const offline = {
      ...fixture,
      cases: [{ id: "offline", input: "offline", checks: [{ field: "area", isNull: true }] }],
    } satisfies EvaluationFixture;

    await expect(runEvaluation(areaDefinition, offline, dependencies())).rejects.toMatchObject({
      kind: "transient",
    });
  });

  it("rejects case input the definition cannot read before running anything", async () => {
    let calls = 0;
    const counting = { ...areaDefinition, run: async () => ({ output: {}, attempts: ++calls }) };
    const badInput = {
      ...fixture,
      cases: [
        ...fixture.cases,
        { id: "number", input: 42, checks: [{ field: "a", isNull: true }] },
      ],
    } satisfies EvaluationFixture;

    await expect(runEvaluation(counting, badInput, dependencies())).rejects.toBeInstanceOf(
      InvalidFixtureError,
    );
    expect(calls).toBe(0);
  });
});

describe("evaluationFixtureSchema", () => {
  it("rejects duplicate case ids", () => {
    const duplicate = { ...fixture, cases: [fixture.cases[0], fixture.cases[0]] };

    expect(evaluationFixtureSchema.safeParse(duplicate).success).toBe(false);
  });

  it("rejects a threshold above 1", () => {
    expect(evaluationFixtureSchema.safeParse({ ...fixture, threshold: 80 }).success).toBe(false);
  });
});

describe("formatEvaluationReport", () => {
  it("lists each case, the failed checks and the score", async () => {
    const report = await runEvaluation(areaDefinition, fixture, dependencies());

    expect(formatEvaluationReport(report)).toBe(
      [
        "area (model qwen2.5:7b)",
        "  pass  named-area     1 attempt   2.0s",
        "  FAIL  wrong-area     1 attempt   2.0s",
        '        area: expected equals "Lavington", got "Runda"',
        "  FAIL  broken-answer  0 attempts  2.0s",
        "        error: model did not return valid JSON after 2 attempts",
        "1 of 3 cases passed (33%), threshold 50%: FAIL",
      ].join("\n"),
    );
  });
});
