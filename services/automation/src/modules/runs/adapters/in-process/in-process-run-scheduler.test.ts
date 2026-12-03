import { describe, expect, it } from "vitest";
import type { ExecuteRun, RunOutcome } from "../../application/execute-run.ts";
import type { WorkflowDefinition } from "../../application/workflow-definition.ts";
import type { Run } from "../../domain/run.ts";
import { createInProcessRunScheduler } from "./in-process-run-scheduler.ts";

const run: Run = {
  id: "run-1",
  workflow: "sample-lead",
  triggerKey: "form-1",
  input: {},
  status: "running",
  failedStep: null,
  failureReason: null,
  minutesSaved: 0,
  startedAt: new Date("2026-12-07T15:00:00.000Z"),
  finishedAt: null,
};
const definition = {} as WorkflowDefinition;
const succeeded: RunOutcome = { runId: "run-1", status: "succeeded", failureReason: null };

function controllableExecution() {
  let finish: (outcome: RunOutcome) => void = () => {};
  let fail: (error: Error) => void = () => {};
  const executeRun: ExecuteRun = () =>
    new Promise<RunOutcome>((resolve, reject) => {
      finish = resolve;
      fail = reject;
    });
  return {
    executeRun,
    finish: (outcome: RunOutcome) => finish(outcome),
    fail: (error: Error) => fail(error),
  };
}

describe("in-process run scheduler", () => {
  it("returns at once and tracks the run until it finishes", async () => {
    const execution = controllableExecution();
    const scheduler = createInProcessRunScheduler({
      executeRun: execution.executeRun,
      onUnexpectedError: () => {},
    });

    scheduler.schedule(run, definition);
    expect(scheduler.pendingCount).toBe(1);

    execution.finish(succeeded);
    await scheduler.drain();
    expect(scheduler.pendingCount).toBe(0);
  });

  it("hands errors the run could not record to the handler", async () => {
    const execution = controllableExecution();
    const unexpected: Array<{ error: unknown; runId: string }> = [];
    const scheduler = createInProcessRunScheduler({
      executeRun: execution.executeRun,
      onUnexpectedError: (error, failedRun) => unexpected.push({ error, runId: failedRun.id }),
    });

    scheduler.schedule(run, definition);
    execution.fail(new Error("connection terminated"));
    await scheduler.drain();

    expect(unexpected).toEqual([{ error: new Error("connection terminated"), runId: "run-1" }]);
    expect(scheduler.pendingCount).toBe(0);
  });

  it("drains runs scheduled while it is already waiting", async () => {
    const executed: string[] = [];
    const scheduler = createInProcessRunScheduler({
      executeRun: async (scheduledRun) => {
        executed.push(scheduledRun.id);
        if (scheduledRun.id === "run-1") {
          scheduler.schedule({ ...run, id: "run-2" }, definition);
        }
        return succeeded;
      },
      onUnexpectedError: () => {},
    });

    scheduler.schedule(run, definition);
    await scheduler.drain();

    expect(executed).toEqual(["run-1", "run-2"]);
    expect(scheduler.pendingCount).toBe(0);
  });
});
