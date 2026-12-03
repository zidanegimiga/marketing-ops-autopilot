import type { Wait } from "../../../shared/wait.ts";
import type { FailureAlert } from "../application/failure-alert.ts";
import type { RetryPolicy } from "../domain/retry-policy.ts";
import type { Run } from "../domain/run.ts";

export const testRetryPolicy: RetryPolicy = {
  maxAttempts: 3,
  baseDelayMilliseconds: 100,
  maxDelayMilliseconds: 1_000,
};

export interface RecordingWait {
  readonly wait: Wait;
  readonly delays: number[];
}

// Resolves at once and remembers each delay, so tests run fast and can
// check the backoff that would have happened.
export function createRecordingWait(): RecordingWait {
  const delays: number[] = [];
  return {
    delays,
    wait: async (milliseconds) => {
      delays.push(milliseconds);
    },
  };
}

export interface RecordingFailureAlert extends FailureAlert {
  readonly alertedRuns: Run[];
}

export function createRecordingFailureAlert(): RecordingFailureAlert {
  const alertedRuns: Run[] = [];
  return {
    alertedRuns,
    runDeadLettered: async (run) => {
      alertedRuns.push(run);
    },
  };
}

export function createSequentialRunIds(): () => string {
  let nextNumber = 1;
  return () => {
    const runId = `run-${nextNumber}`;
    nextNumber += 1;
    return runId;
  };
}
