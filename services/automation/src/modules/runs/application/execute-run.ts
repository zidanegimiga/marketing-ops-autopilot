import type { Clock } from "../../../shared/clock.ts";
import type { Run, RunStatus } from "../domain/run.ts";
import type { FailureAlert } from "./failure-alert.ts";
import { StepFailedError } from "./run-errors.ts";
import type { RunRepository } from "./run-repository.ts";
import { createStepRunner, type StepRunnerDependencies } from "./step-runner.ts";
import type { WorkflowDefinition } from "./workflow-definition.ts";

export interface RunOutcome {
  readonly runId: string;
  readonly status: RunStatus;
  readonly failureReason: string | null;
}

export interface ExecuteRunDependencies extends StepRunnerDependencies {
  readonly repository: RunRepository;
  readonly failureAlert: FailureAlert;
  readonly clock: Clock;
}

export type ExecuteRun = (run: Run, definition: WorkflowDefinition) => Promise<RunOutcome>;

// Runs a recorded run's workflow from the top. Steps that already succeeded
// are skipped by the step runner, so this serves both new runs and resends.
export function createExecuteRun(dependencies: ExecuteRunDependencies): ExecuteRun {
  return async function executeRun(run, definition) {
    try {
      const input = definition.parseInput(run.input);
      await definition.execute(input, createStepRunner(run.id, dependencies));
    } catch (error) {
      return deadLetter(run, error, dependencies);
    }
    await dependencies.repository.markSucceeded(
      run.id,
      definition.minutesSavedPerRun,
      dependencies.clock.now(),
    );
    return { runId: run.id, status: "succeeded", failureReason: null };
  };
}

async function deadLetter(
  run: Run,
  error: unknown,
  { repository, failureAlert, clock }: ExecuteRunDependencies,
): Promise<RunOutcome> {
  const reason = error instanceof Error ? error.message : "unknown failure";
  const failedStep = error instanceof StepFailedError ? error.stepName : null;
  await repository.moveToDeadLetters(run.id, { failedStep, reason, finishedAt: clock.now() });
  await alertWithoutFailing(run.id, repository, failureAlert);
  return { runId: run.id, status: "dead_lettered", failureReason: reason };
}

// The run is already safe in the dead-letter list, so a failing alert must not
// turn into a second failure. The console still shows the run.
async function alertWithoutFailing(
  runId: string,
  repository: RunRepository,
  failureAlert: FailureAlert,
): Promise<void> {
  const deadLetteredRun = await repository.findRun(runId);
  if (deadLetteredRun === undefined) {
    return;
  }
  try {
    await failureAlert.runDeadLettered(deadLetteredRun);
  } catch {
    // Deliberately ignored; see above.
  }
}
