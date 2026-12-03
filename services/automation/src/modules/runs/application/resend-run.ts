import { canResend } from "../domain/run.ts";
import type { ExecuteRun, RunOutcome } from "./execute-run.ts";
import { RunNotFoundError, RunNotResendableError } from "./run-errors.ts";
import type { RunRepository } from "./run-repository.ts";
import type { WorkflowRegistry } from "./workflow-registry.ts";

export interface ResendRunDependencies {
  readonly repository: RunRepository;
  readonly workflows: WorkflowRegistry;
  readonly executeRun: ExecuteRun;
}

export type ResendRun = (runId: string) => Promise<RunOutcome>;

// Picks a dead-lettered run up again with its original input. Steps that
// succeeded the first time are skipped, so nothing is created twice.
export function createResendRun({
  repository,
  workflows,
  executeRun,
}: ResendRunDependencies): ResendRun {
  return async function resendRun(runId) {
    const run = await repository.findRun(runId);
    if (run === undefined) {
      throw new RunNotFoundError(runId);
    }
    if (!canResend(run)) {
      throw new RunNotResendableError(runId, run.status);
    }
    const definition = workflows.find(run.workflow);
    await repository.markRunning(runId);
    return executeRun(run, definition);
  };
}
