import type { FastifyBaseLogger } from "fastify";
import { describe, expect, it } from "vitest";
import type { Run } from "../../domain/run.ts";
import { createLoggingFailureAlert } from "./logging-failure-alert.ts";

describe("logging failure alert", () => {
  it("logs the run, the failed step and the reason, but not the input", async () => {
    const entries: unknown[][] = [];
    // Only error() is used; the rest of the logger is not needed here.
    const logger = {
      error: (...entry: unknown[]) => entries.push(entry),
    } as unknown as FastifyBaseLogger;
    const run: Run = {
      id: "run-1",
      workflow: "lead-follow-up",
      triggerKey: "form-submission-41",
      input: { email: "jordan@example.com" },
      status: "dead_lettered",
      failedStep: "create-deal",
      failureReason: "Property 'lead_source' does not exist",
      minutesSaved: 0,
      startedAt: new Date("2026-12-07T15:00:00.000Z"),
      finishedAt: new Date("2026-12-07T15:00:02.000Z"),
    };

    await createLoggingFailureAlert(logger).runDeadLettered(run);

    expect(entries).toEqual([
      [
        {
          runId: "run-1",
          workflow: "lead-follow-up",
          failedStep: "create-deal",
          failureReason: "Property 'lead_source' does not exist",
        },
        "run moved to the dead-letter list",
      ],
    ]);
    expect(JSON.stringify(entries)).not.toContain("jordan@example.com");
  });
});
