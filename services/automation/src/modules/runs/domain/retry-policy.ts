import type { StepFailure } from "./step-failure.ts";

export interface RetryPolicy {
  readonly maxAttempts: number;
  readonly baseDelayMilliseconds: number;
  readonly maxDelayMilliseconds: number;
}

export const defaultRetryPolicy: RetryPolicy = {
  maxAttempts: 4,
  baseDelayMilliseconds: 500,
  maxDelayMilliseconds: 30_000,
};

export function shouldRetry(
  failure: StepFailure,
  attemptNumber: number,
  policy: RetryPolicy,
): boolean {
  return failure.kind === "transient" && attemptNumber < policy.maxAttempts;
}

// Exponential backoff with full jitter: the ceiling doubles after each attempt
// up to the maximum, and the delay is a random point below the ceiling so
// many failing runs do not retry at the same moment.
export function backoffDelay(
  attemptNumber: number,
  policy: RetryPolicy,
  randomFraction: number,
): number {
  const exponentialDelay = policy.baseDelayMilliseconds * 2 ** (attemptNumber - 1);
  const ceiling = Math.min(policy.maxDelayMilliseconds, exponentialDelay);
  return Math.round(ceiling * randomFraction);
}
