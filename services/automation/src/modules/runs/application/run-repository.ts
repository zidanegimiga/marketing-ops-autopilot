import type { Run, RunStatus, StepRecord } from "../domain/run.ts";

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

// Where the previous page ended: runs are listed newest first by start time,
// with the id breaking ties.
export interface RunCursor {
  readonly startedAt: Date;
  readonly id: string;
}

export interface RunListQuery {
  readonly status?: RunStatus;
  readonly workflow?: string;
  readonly limit: number;
  readonly before?: RunCursor | undefined;
}

export interface RunPage {
  readonly runs: readonly Run[];
  // Null on the last page.
  readonly next: RunCursor | null;
}

export interface WorkflowRunCounts {
  readonly workflow: string;
  readonly running: number;
  readonly succeeded: number;
  readonly deadLettered: number;
}

export interface RunSummary {
  // From runs that succeeded since the given time.
  readonly minutesSaved: number;
  // Runs started since the given time, by workflow in name order.
  readonly workflows: readonly WorkflowRunCounts[];
  // Every run waiting in the dead-letter list, however old.
  readonly deadLetters: number;
}

export interface RunRepository {
  startRun(newRun: NewRun): Promise<StartedRun>;
  findRun(runId: string): Promise<Run | undefined>;
  findSucceededStep(runId: string, stepName: string): Promise<StepRecord | undefined>;
  recordStepSucceeded(step: SucceededStep): Promise<void>;
  recordStepFailed(step: FailedStep): Promise<void>;
  markSucceeded(runId: string, minutesSaved: number, finishedAt: Date): Promise<void>;
  moveToDeadLetters(runId: string, deadLetter: DeadLetter): Promise<void>;
  // Moves a dead-lettered run back to running and clears its failure. Answers
  // undefined when the run is not dead-lettered, so of two resends at once
  // only one reopens it.
  reopenDeadLetter(runId: string): Promise<Run | undefined>;
  listDeadLetters(): Promise<readonly Run[]>;
  // Moves every run still marked running to the dead-letter list and answers
  // the moved runs. Called at startup, when no run can be in progress.
  deadLetterRunningRuns(reason: string, finishedAt: Date): Promise<readonly Run[]>;
  listRuns(query: RunListQuery): Promise<RunPage>;
  // In the order the steps first ran. Empty for a run with no steps or no run.
  listSteps(runId: string): Promise<readonly StepRecord[]>;
  summarize(since: Date): Promise<RunSummary>;
}
