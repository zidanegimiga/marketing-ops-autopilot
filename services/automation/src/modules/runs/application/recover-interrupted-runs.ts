import type { Clock } from "../../../shared/clock.ts";
import type { FailureAlert } from "./failure-alert.ts";
import type { RunRepository } from "./run-repository.ts";

export const interruptedRunReason = "The service stopped during this run. Resend it to continue.";

export interface RecoverInterruptedRunsDependencies {
  readonly repository: RunRepository;
  readonly failureAlert: FailureAlert;
  readonly clock: Clock;
}

// Runs left marked running by a stopped process can never finish on their
// own. At startup they become dead letters, so they can be resent. Assumes a
// single service instance; see decision 0018.
export function createRecoverInterruptedRuns({
  repository,
  failureAlert,
  clock,
}: RecoverInterruptedRunsDependencies): () => Promise<number> {
  return async () => {
    const moved = await repository.deadLetterRunningRuns(interruptedRunReason, clock.now());
    for (const run of moved) {
      // The run is already safe in the dead-letter list; a failing alert must
      // not stop the service from starting.
      await failureAlert.runDeadLettered(run).catch(() => undefined);
    }
    return moved.length;
  };
}
