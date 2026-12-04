import type { RandomFraction } from "../../../shared/random-fraction.ts";
import type { Wait } from "../../../shared/wait.ts";
import { idempotencyKeyFor } from "../domain/idempotency-key.ts";
import { backoffDelay, type RetryPolicy, shouldRetry } from "../domain/retry-policy.ts";
import { classifyFailure } from "../domain/step-failure.ts";
import { StepFailedError } from "./run-errors.ts";
import type { RunRepository } from "./run-repository.ts";
import type { StepRunner } from "./workflow-definition.ts";

export interface StepRunnerDependencies {
  readonly repository: RunRepository;
  readonly retryPolicy: RetryPolicy;
  readonly wait: Wait;
  readonly randomFraction: RandomFraction;
}

export function createStepRunner(runId: string, dependencies: StepRunnerDependencies): StepRunner {
  return {
    runId,
    async run<Output>(stepName: string, action: (idempotencyKey: string) => Promise<Output>) {
      const completedStep = await dependencies.repository.findSucceededStep(runId, stepName);
      if (completedStep !== undefined) {
        return completedStep.output as Output;
      }
      return attemptUntilDone({ runId, stepName, action }, dependencies);
    },
  };
}

interface StepAttempt<Output> {
  readonly runId: string;
  readonly stepName: string;
  readonly action: (idempotencyKey: string) => Promise<Output>;
}

async function attemptUntilDone<Output>(
  { runId, stepName, action }: StepAttempt<Output>,
  { repository, retryPolicy, wait, randomFraction }: StepRunnerDependencies,
): Promise<Output> {
  const idempotencyKey = idempotencyKeyFor(runId, stepName);

  for (let attemptNumber = 1; ; attemptNumber += 1) {
    try {
      const output = await action(idempotencyKey);
      await repository.recordStepSucceeded({
        runId,
        name: stepName,
        idempotencyKey,
        output,
        attempts: attemptNumber,
      });
      return output;
    } catch (error) {
      const failure = classifyFailure(error);
      if (!shouldRetry(failure, attemptNumber, retryPolicy)) {
        await repository.recordStepFailed({
          runId,
          name: stepName,
          idempotencyKey,
          attempts: attemptNumber,
          error: failure.message,
        });
        throw new StepFailedError(stepName, failure.message, { cause: failure });
      }
      await wait(backoffDelay(attemptNumber, retryPolicy, randomFraction()));
    }
  }
}
