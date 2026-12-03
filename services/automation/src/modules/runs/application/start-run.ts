import type { Clock } from "../../../shared/clock.ts";
import type { ExecuteRun, RunOutcome } from "./execute-run.ts";
import type { RunRepository } from "./run-repository.ts";
import type { WorkflowRegistry } from "./workflow-registry.ts";

export interface StartRunRequest {
  readonly workflow: string;
  readonly triggerKey: string;
  readonly input: unknown;
}

export interface StartRunOutcome extends RunOutcome {
  // True when the same event was received before; the earlier run is reported
  // and nothing is executed again.
  readonly duplicate: boolean;
}

export interface StartRunDependencies {
  readonly repository: RunRepository;
  readonly workflows: WorkflowRegistry;
  readonly executeRun: ExecuteRun;
  readonly clock: Clock;
}

export type StartRun = (request: StartRunRequest) => Promise<StartRunOutcome>;

export function createStartRun({
  repository,
  workflows,
  executeRun,
  clock,
}: StartRunDependencies): StartRun {
  return async function startRun(request) {
    const definition = workflows.find(request.workflow);
    const { run, alreadyExisted } = await repository.startRun({
      workflow: request.workflow,
      triggerKey: request.triggerKey,
      input: request.input,
      startedAt: clock.now(),
    });

    if (alreadyExisted) {
      return {
        runId: run.id,
        status: run.status,
        failureReason: run.failureReason,
        duplicate: true,
      };
    }
    const outcome = await executeRun(run, definition);
    return { ...outcome, duplicate: false };
  };
}
