import type { Run, RunStatus, StepRecord, StepStatus } from "../../domain/run.ts";

export const runColumns = `id, workflow, trigger_key, input, status, failed_step,
  failure_reason, minutes_saved, started_at, finished_at`;

export const stepColumns = `run_id, name, idempotency_key, status, output, attempts, last_error`;

export interface RunRow {
  id: string;
  workflow: string;
  trigger_key: string;
  input: unknown;
  status: RunStatus;
  failed_step: string | null;
  failure_reason: string | null;
  minutes_saved: number;
  started_at: Date;
  finished_at: Date | null;
}

export interface StepRow {
  run_id: string;
  name: string;
  idempotency_key: string;
  status: StepStatus;
  output: unknown;
  attempts: number;
  last_error: string | null;
}

export function toRun(row: RunRow): Run {
  return {
    id: row.id,
    workflow: row.workflow,
    triggerKey: row.trigger_key,
    input: row.input,
    status: row.status,
    failedStep: row.failed_step,
    failureReason: row.failure_reason,
    minutesSaved: row.minutes_saved,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
  };
}

export function toStepRecord(row: StepRow): StepRecord {
  return {
    runId: row.run_id,
    name: row.name,
    idempotencyKey: row.idempotency_key,
    status: row.status,
    output: row.output,
    attempts: row.attempts,
    lastError: row.last_error,
  };
}

// jsonb parameters are sent as text; undefined becomes JSON null.
export function toJsonParameter(value: unknown): string {
  return JSON.stringify(value ?? null);
}
