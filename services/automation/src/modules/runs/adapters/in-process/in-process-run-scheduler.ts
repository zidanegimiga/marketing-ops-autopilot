import type { ExecuteRun } from "../../application/execute-run.ts";
import type { RunScheduler } from "../../application/run-scheduler.ts";
import type { Run } from "../../domain/run.ts";

export interface InProcessRunScheduler extends RunScheduler {
  readonly pendingCount: number;
  // Resolves once every scheduled run has finished, including runs scheduled
  // while waiting. Called on shutdown and by tests.
  drain(): Promise<void>;
}

export interface InProcessRunSchedulerDependencies {
  readonly executeRun: ExecuteRun;
  // executeRun records failures itself; this only sees errors it could not
  // record, such as the database going away mid-run.
  readonly onUnexpectedError: (error: unknown, run: Run) => void;
}

export function createInProcessRunScheduler({
  executeRun,
  onUnexpectedError,
}: InProcessRunSchedulerDependencies): InProcessRunScheduler {
  const pending = new Set<Promise<void>>();

  return {
    schedule(run, definition) {
      const execution: Promise<void> = executeRun(run, definition)
        .then(() => undefined)
        .catch((error: unknown) => onUnexpectedError(error, run))
        .finally(() => pending.delete(execution));
      pending.add(execution);
    },

    get pendingCount() {
      return pending.size;
    },

    async drain() {
      while (pending.size > 0) {
        await Promise.allSettled([...pending]);
      }
    },
  };
}
