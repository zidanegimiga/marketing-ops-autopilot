import { describe, expect, it } from "vitest";
import { createFixedClock } from "../../../shared/clock.ts";
import { createInMemoryRunRepository } from "../adapters/in-memory/in-memory-run-repository.ts";
import { createRecordingFailureAlert } from "../testing/run-test-doubles.ts";
import type { FailureAlert } from "./failure-alert.ts";
import { createRecoverInterruptedRuns, interruptedRunReason } from "./recover-interrupted-runs.ts";

const now = new Date("2026-12-07T15:00:00.000Z");

async function repositoryWithOneRunningRun() {
  const repository = createInMemoryRunRepository();
  const { run } = await repository.startRun({
    workflow: "lead-follow-up",
    triggerKey: "form-41",
    input: {},
    startedAt: new Date("2026-12-07T14:59:00.000Z"),
  });
  return { repository, runId: run.id };
}

describe("recovering interrupted runs", () => {
  it("dead-letters runs left running, with a reason that says to resend, and alerts", async () => {
    const { repository, runId } = await repositoryWithOneRunningRun();
    const failureAlert = createRecordingFailureAlert();
    const recover = createRecoverInterruptedRuns({
      repository,
      failureAlert,
      clock: createFixedClock(now),
    });

    expect(await recover()).toBe(1);

    await expect(repository.findRun(runId)).resolves.toMatchObject({
      status: "dead_lettered",
      failureReason: interruptedRunReason,
      finishedAt: now,
    });
    expect(failureAlert.alertedRuns).toEqual([expect.objectContaining({ id: runId })]);
  });

  it("still recovers every run when the alert fails", async () => {
    const { repository, runId } = await repositoryWithOneRunningRun();
    const brokenAlert: FailureAlert = {
      runDeadLettered: async () => {
        throw new Error("Slack is down");
      },
    };
    const recover = createRecoverInterruptedRuns({
      repository,
      failureAlert: brokenAlert,
      clock: createFixedClock(now),
    });

    await expect(recover()).resolves.toBe(1);
    await expect(repository.findRun(runId)).resolves.toMatchObject({ status: "dead_lettered" });
  });
});
