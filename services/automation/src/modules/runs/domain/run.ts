export const runStatuses = ["running", "succeeded", "dead_lettered"] as const;

export type RunStatus = (typeof runStatuses)[number];

export interface Run {
  readonly id: string;
  readonly workflow: string;
  // Identifies the event that started the run, so a repeated webhook does not start a second run.
  readonly triggerKey: string;
  readonly input: unknown;
  readonly status: RunStatus;
  readonly failedStep: string | null;
  readonly failureReason: string | null;
  readonly minutesSaved: number;
  readonly startedAt: Date;
  readonly finishedAt: Date | null;
}

export type StepStatus = "succeeded" | "failed";

export interface StepRecord {
  readonly runId: string;
  readonly name: string;
  readonly idempotencyKey: string;
  readonly status: StepStatus;
  readonly output: unknown;
  readonly attempts: number;
  readonly lastError: string | null;
}

export function canResend(run: Run): boolean {
  return run.status === "dead_lettered";
}
