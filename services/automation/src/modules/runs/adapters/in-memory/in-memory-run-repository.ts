import { randomUUID } from "node:crypto";
import { RunNotFoundError } from "../../application/run-errors.ts";
import type {
  RunCursor,
  RunRepository,
  WorkflowRunCounts,
} from "../../application/run-repository.ts";
import type { Run, StepRecord } from "../../domain/run.ts";

export interface InMemoryRunRepositoryOptions {
  readonly createRunId?: () => string;
}

// Keeps runs in process memory. Used by tests and for running the service
// without Postgres; everything is lost on restart.
export function createInMemoryRunRepository(
  options: InMemoryRunRepositoryOptions = {},
): RunRepository {
  const createRunId = options.createRunId ?? randomUUID;
  const runsById = new Map<string, Run>();
  const stepsByKey = new Map<string, StepRecord>();

  function requireRun(runId: string): Run {
    const run = runsById.get(runId);
    if (run === undefined) {
      throw new RunNotFoundError(runId);
    }
    return run;
  }

  function updateRun(runId: string, changes: Partial<Run>): void {
    runsById.set(runId, { ...requireRun(runId), ...changes });
  }

  function findByTrigger(workflow: string, triggerKey: string): Run | undefined {
    return [...runsById.values()].find(
      (run) => run.workflow === workflow && run.triggerKey === triggerKey,
    );
  }

  return {
    async startRun(newRun) {
      const existingRun = findByTrigger(newRun.workflow, newRun.triggerKey);
      if (existingRun !== undefined) {
        return { run: existingRun, alreadyExisted: true };
      }
      const run: Run = {
        id: createRunId(),
        workflow: newRun.workflow,
        triggerKey: newRun.triggerKey,
        input: structuredClone(newRun.input),
        status: "running",
        failedStep: null,
        failureReason: null,
        minutesSaved: 0,
        startedAt: newRun.startedAt,
        finishedAt: null,
      };
      runsById.set(run.id, run);
      return { run, alreadyExisted: false };
    },

    async findRun(runId) {
      return runsById.get(runId);
    },

    async findSucceededStep(runId, stepName) {
      const step = stepsByKey.get(`${runId}/${stepName}`);
      return step?.status === "succeeded" ? step : undefined;
    },

    async recordStepSucceeded(step) {
      requireRun(step.runId);
      stepsByKey.set(`${step.runId}/${step.name}`, {
        runId: step.runId,
        name: step.name,
        idempotencyKey: step.idempotencyKey,
        status: "succeeded",
        output: structuredClone(step.output ?? null),
        attempts: step.attempts,
        lastError: null,
      });
    },

    async recordStepFailed(step) {
      requireRun(step.runId);
      stepsByKey.set(`${step.runId}/${step.name}`, {
        runId: step.runId,
        name: step.name,
        idempotencyKey: step.idempotencyKey,
        status: "failed",
        output: null,
        attempts: step.attempts,
        lastError: step.error,
      });
    },

    async markSucceeded(runId, minutesSaved, finishedAt) {
      updateRun(runId, { status: "succeeded", minutesSaved, finishedAt });
    },

    async moveToDeadLetters(runId, deadLetter) {
      updateRun(runId, {
        status: "dead_lettered",
        failedStep: deadLetter.failedStep,
        failureReason: deadLetter.reason,
        finishedAt: deadLetter.finishedAt,
      });
    },

    async reopenDeadLetter(runId) {
      if (requireRun(runId).status !== "dead_lettered") {
        return undefined;
      }
      updateRun(runId, {
        status: "running",
        failedStep: null,
        failureReason: null,
        finishedAt: null,
      });
      return runsById.get(runId);
    },

    async listDeadLetters() {
      return [...runsById.values()]
        .filter((run) => run.status === "dead_lettered")
        .sort((first, second) => second.startedAt.getTime() - first.startedAt.getTime());
    },

    async deadLetterRunningRuns(reason, finishedAt) {
      const moved: Run[] = [];
      for (const run of runsById.values()) {
        if (run.status === "running") {
          const deadLettered: Run = {
            ...run,
            status: "dead_lettered",
            failedStep: null,
            failureReason: reason,
            finishedAt,
          };
          runsById.set(run.id, deadLettered);
          moved.push(deadLettered);
        }
      }
      return moved;
    },

    async listRuns({ status, workflow, limit, before }) {
      const matching = [...runsById.values()]
        .filter((run) => status === undefined || run.status === status)
        .filter((run) => workflow === undefined || run.workflow === workflow)
        .filter((run) => before === undefined || isBefore(run, before))
        .sort((first, second) => (isBefore(first, second) ? 1 : -1));
      const runs = matching.slice(0, limit);
      const last = runs.at(-1);
      return {
        runs,
        next:
          matching.length > limit && last !== undefined
            ? { startedAt: last.startedAt, id: last.id }
            : null,
      };
    },

    async listSteps(runId) {
      // A Map keeps the order keys were first set, which is the order steps first ran.
      return [...stepsByKey.values()].filter((step) => step.runId === runId);
    },

    async summarize(since) {
      const runs = [...runsById.values()];
      const counts = new Map<string, WorkflowRunCounts>();
      for (const run of runs.filter(({ startedAt }) => startedAt >= since)) {
        const current = counts.get(run.workflow) ?? {
          workflow: run.workflow,
          running: 0,
          succeeded: 0,
          deadLettered: 0,
        };
        counts.set(run.workflow, {
          ...current,
          running: current.running + (run.status === "running" ? 1 : 0),
          succeeded: current.succeeded + (run.status === "succeeded" ? 1 : 0),
          deadLettered: current.deadLettered + (run.status === "dead_lettered" ? 1 : 0),
        });
      }
      return {
        minutesSaved: runs
          .filter(
            (run) =>
              run.status === "succeeded" && run.finishedAt !== null && run.finishedAt >= since,
          )
          .reduce((total, run) => total + run.minutesSaved, 0),
        workflows: [...counts.values()].sort((first, second) =>
          first.workflow.localeCompare(second.workflow),
        ),
        deadLetters: runs.filter((run) => run.status === "dead_lettered").length,
      };
    },
  };
}

// Newest first: a later start comes before, and the larger id breaks a tie.
function isBefore(run: RunCursor, cursor: RunCursor): boolean {
  const difference = run.startedAt.getTime() - cursor.startedAt.getTime();
  return difference < 0 || (difference === 0 && run.id < cursor.id);
}
