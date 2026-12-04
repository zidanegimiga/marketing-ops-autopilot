import type { RunStatus } from "../domain/run.ts";
import { RunNotFoundError, RunNotResendableError } from "./run-errors.ts";
import type { RunRepository } from "./run-repository.ts";
import type { RunScheduler } from "./run-scheduler.ts";
import type { WorkflowRegistry } from "./workflow-registry.ts";

export interface ResendRunDependencies {
  readonly repository: RunRepository;
  readonly workflows: WorkflowRegistry;
  readonly scheduler: RunScheduler;
}

export interface ResendRunOutcome {
  readonly runId: string;
  readonly status: RunStatus;
}

export type ResendRun = (runId: string) => Promise<ResendRunOutcome>;

// Picks a dead-lettered run up again with its original input and hands it to
// the scheduler, like a new run. Steps that succeeded the first time are
// skipped, so nothing is created twice.
export function createResendRun({
  repository,
  workflows,
  scheduler,
}: ResendRunDependencies): ResendRun {
  return async function resendRun(runId) {
    const run = await repository.findRun(runId);
    if (run === undefined) {
      throw new RunNotFoundError(runId);
    }
    const definition = workflows.find(run.workflow);
    const reopened = await repository.reopenDeadLetter(runId);
    if (reopened === undefined) {
      throw new RunNotResendableError(runId, run.status);
    }
    scheduler.schedule(reopened, definition);
    return { runId, status: reopened.status };
  };
}
