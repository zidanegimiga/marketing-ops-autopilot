import type { Clock } from "../../../shared/clock.ts";
import { StepFailure } from "../../runs/domain/step-failure.ts";
import { applyCheck, type CheckResult } from "../domain/evaluation-check.ts";
import { type EvaluationScore, scoreEvaluation } from "../domain/evaluation-score.ts";
import type { EvaluationDefinition } from "./evaluation-definition.ts";
import type { EvaluationFixture } from "./evaluation-fixture.ts";

export interface CaseResult {
  readonly id: string;
  readonly passed: boolean;
  readonly checks: readonly CheckResult[];
  readonly attempts: number;
  readonly milliseconds: number;
  readonly error?: string;
}

export interface EvaluationReport {
  readonly evaluation: string;
  readonly model: string;
  readonly cases: readonly CaseResult[];
  readonly score: EvaluationScore;
}

export class InvalidFixtureError extends Error {
  constructor(evaluation: string, caseId: string, problems: readonly string[]) {
    super(`Case ${caseId} in ${evaluation} has invalid input: ${problems.join("; ")}`);
    this.name = "InvalidFixtureError";
  }
}

export interface RunEvaluationDependencies {
  readonly clock: Clock;
  readonly model: string;
}

// Runs the cases one after another, since a local model serves one request at
// a time. A permanent failure fails its case. A transient one (the model is
// down or slow) stops the run, because the score would mean nothing.
export async function runEvaluation<Input>(
  definition: EvaluationDefinition<Input>,
  fixture: EvaluationFixture,
  { clock, model }: RunEvaluationDependencies,
): Promise<EvaluationReport> {
  const inputs = fixture.cases.map((testCase) => {
    const parsed = definition.inputSchema.safeParse(testCase.input);
    if (!parsed.success) {
      throw new InvalidFixtureError(
        fixture.evaluation,
        testCase.id,
        parsed.error.issues.map((issue) => issue.message),
      );
    }
    return parsed.data;
  });

  const cases: CaseResult[] = [];
  for (const [index, testCase] of fixture.cases.entries()) {
    const started = clock.now().getTime();
    try {
      const answer = await definition.run(inputs[index] as Input);
      const checks = testCase.checks.map((check) => applyCheck(check, answer.output));
      cases.push({
        id: testCase.id,
        passed: checks.every((check) => check.passed),
        checks,
        attempts: answer.attempts,
        milliseconds: clock.now().getTime() - started,
      });
    } catch (error) {
      if (error instanceof StepFailure && error.kind === "transient") {
        throw error;
      }
      cases.push({
        id: testCase.id,
        passed: false,
        checks: [],
        attempts: 0,
        milliseconds: clock.now().getTime() - started,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return {
    evaluation: fixture.evaluation,
    model,
    cases,
    score: scoreEvaluation(cases, fixture.threshold),
  };
}
