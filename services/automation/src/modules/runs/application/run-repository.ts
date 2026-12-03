import type { Run, StepRecord } from "../domain/run.ts";

export interface NewRun {
  readonly workflow: string;
  readonly triggerKey: string;
  readonly input: unknown;
  readonly startedAt: Date;
}

export interface StartedRun {
  readonly run: Run;
  // True when a run for the same workflow and trigger key was already recorded.
  readonly alreadyExisted: boolean;
}

export interface SucceededStep {
  readonly runId: string;
  readonly name: string;
  readonly idempotencyKey: string;
  // Stored as JSON, so it must be a plain value.
  readonly output: unknown;
  readonly attempts: number;
}

export interface FailedStep {
  readonly runId: string;
  readonly name: string;
  readonly idempotencyKey: string;
  readonly attempts: number;
  readonly error: string;
}

export interface DeadLetter {
  readonly failedStep: string | null;
  readonly reason: string;
  readonly finishedAt: Date;
}

export interface RunRepository {
  startRun(newRun: NewRun): Promise<StartedRun>;
  findRun(runId: string): Promise<Run | undefined>;
  findSucceededStep(runId: string, stepName: string): Promise<StepRecord | undefined>;
  recordStepSucceeded(step: SucceededStep): Promise<void>;
  recordStepFailed(step: FailedStep): Promise<void>;
  markSucceeded(runId: string, minutesSaved: number, finishedAt: Date): Promise<void>;
  moveToDeadLetters(runId: string, deadLetter: DeadLetter): Promise<void>;
  markRunning(runId: string): Promise<void>;
  listDeadLetters(): Promise<readonly Run[]>;
}
