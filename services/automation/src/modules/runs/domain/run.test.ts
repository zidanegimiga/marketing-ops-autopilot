import { describe, expect, it } from "vitest";
import { canResend, type Run, type RunStatus } from "./run.ts";

function runWithStatus(status: RunStatus): Run {
  return {
    id: "run-1",
    workflow: "lead-follow-up",
    triggerKey: "form-1",
    input: {},
    status,
    failedStep: null,
    failureReason: null,
    minutesSaved: 0,
    startedAt: new Date("2026-12-07T15:00:00.000Z"),
    finishedAt: null,
  };
}

describe("canResend", () => {
  it("allows resending a dead-lettered run", () => {
    expect(canResend(runWithStatus("dead_lettered"))).toBe(true);
  });

  it("refuses a run that is still running or already succeeded", () => {
    expect(canResend(runWithStatus("running"))).toBe(false);
    expect(canResend(runWithStatus("succeeded"))).toBe(false);
  });
});
