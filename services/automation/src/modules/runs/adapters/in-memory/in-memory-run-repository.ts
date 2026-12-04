import { randomUUID } from "node:crypto";
import { RunNotFoundError } from "../../application/run-errors.ts";
import type { RunRepository } from "../../application/run-repository.ts";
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
  };
}
