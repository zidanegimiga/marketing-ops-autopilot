import type { Pool } from "pg";
import { RunNotFoundError } from "../../application/run-errors.ts";
import type {
  FailedStep,
  NewRun,
  RunRepository,
  SucceededStep,
} from "../../application/run-repository.ts";
import type { Run } from "../../domain/run.ts";
import {
  type RunRow,
  runColumns,
  type StepRow,
  stepColumns,
  toJsonParameter,
  toRun,
  toStepRecord,
} from "./run-rows.ts";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const foreignKeyViolation = "23503";

export type Queryable = Pick<Pool, "query">;

export function createPostgresRunRepository(database: Queryable): RunRepository {
  async function findRun(runId: string): Promise<Run | undefined> {
    if (!uuidPattern.test(runId)) {
      return undefined;
    }
    const result = await database.query<RunRow>(`select ${runColumns} from runs where id = $1`, [
      runId,
    ]);
    const row = result.rows[0];
    return row === undefined ? undefined : toRun(row);
  }

  async function updateRun(runId: string, setClause: string, values: unknown[]): Promise<void> {
    if (!uuidPattern.test(runId)) {
      throw new RunNotFoundError(runId);
    }
    const result = await database.query(`update runs set ${setClause} where id = $1`, [
      runId,
      ...values,
    ]);
    if (result.rowCount === 0) {
      throw new RunNotFoundError(runId);
    }
  }

  async function saveStep(runId: string, query: string, values: unknown[]): Promise<void> {
    if (!uuidPattern.test(runId)) {
      throw new RunNotFoundError(runId);
    }
    try {
      await database.query(query, values);
    } catch (error) {
      if (isForeignKeyViolation(error)) {
        throw new RunNotFoundError(runId);
      }
      throw error;
    }
  }

  return {
    findRun,

    async startRun(newRun: NewRun) {
      const inserted = await database.query<RunRow>(
        `insert into runs (workflow, trigger_key, input, status, started_at)
         values ($1, $2, $3::jsonb, 'running', $4)
         on conflict (workflow, trigger_key) do nothing
         returning ${runColumns}`,
        [newRun.workflow, newRun.triggerKey, toJsonParameter(newRun.input), newRun.startedAt],
      );
      const insertedRow = inserted.rows[0];
      if (insertedRow !== undefined) {
        return { run: toRun(insertedRow), alreadyExisted: false };
      }
      // Read in a separate statement so a row committed by a concurrent insert is visible.
      const existing = await database.query<RunRow>(
        `select ${runColumns} from runs where workflow = $1 and trigger_key = $2`,
        [newRun.workflow, newRun.triggerKey],
      );
      const existingRow = existing.rows[0];
      if (existingRow === undefined) {
        throw new Error(
          `Run for ${newRun.workflow}/${newRun.triggerKey} vanished after a conflict`,
        );
      }
      return { run: toRun(existingRow), alreadyExisted: true };
    },

    async findSucceededStep(runId, stepName) {
      if (!uuidPattern.test(runId)) {
        return undefined;
      }
      const result = await database.query<StepRow>(
        `select ${stepColumns} from run_steps
         where run_id = $1 and name = $2 and status = 'succeeded'`,
        [runId, stepName],
      );
      const row = result.rows[0];
      return row === undefined ? undefined : toStepRecord(row);
    },

    async recordStepSucceeded(step: SucceededStep) {
      await saveStep(
        step.runId,
        `insert into run_steps (run_id, name, idempotency_key, status, output, attempts, last_error)
         values ($1, $2, $3, 'succeeded', $4::jsonb, $5, null)
         on conflict (run_id, name) do update set
           status = 'succeeded', output = excluded.output, attempts = excluded.attempts,
           last_error = null, updated_at = now()`,
        [step.runId, step.name, step.idempotencyKey, toJsonParameter(step.output), step.attempts],
      );
    },

    async recordStepFailed(step: FailedStep) {
      await saveStep(
        step.runId,
        `insert into run_steps (run_id, name, idempotency_key, status, attempts, last_error)
         values ($1, $2, $3, 'failed', $4, $5)
         on conflict (run_id, name) do update set
           status = 'failed', output = 'null', attempts = excluded.attempts,
           last_error = excluded.last_error, updated_at = now()`,
        [step.runId, step.name, step.idempotencyKey, step.attempts, step.error],
      );
    },

    async markSucceeded(runId, minutesSaved, finishedAt) {
      await updateRun(runId, "status = 'succeeded', minutes_saved = $2, finished_at = $3", [
        minutesSaved,
        finishedAt,
      ]);
    },

    async moveToDeadLetters(runId, deadLetter) {
      await updateRun(
        runId,
        "status = 'dead_lettered', failed_step = $2, failure_reason = $3, finished_at = $4",
        [deadLetter.failedStep, deadLetter.reason, deadLetter.finishedAt],
      );
    },

    async reopenDeadLetter(runId) {
      if (!uuidPattern.test(runId)) {
        throw new RunNotFoundError(runId);
      }
      const result = await database.query<RunRow>(
        `update runs set status = 'running', failed_step = null, failure_reason = null,
           finished_at = null
         where id = $1 and status = 'dead_lettered'
         returning ${runColumns}`,
        [runId],
      );
      const row = result.rows[0];
      if (row !== undefined) {
        return toRun(row);
      }
      if ((await findRun(runId)) === undefined) {
        throw new RunNotFoundError(runId);
      }
      return undefined;
    },

    async listDeadLetters() {
      const result = await database.query<RunRow>(
        `select ${runColumns} from runs where status = 'dead_lettered'
         order by started_at desc, id`,
      );
      return result.rows.map(toRun);
    },
  };
}

function isForeignKeyViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === foreignKeyViolation
  );
}
