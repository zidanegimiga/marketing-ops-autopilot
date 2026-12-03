import { beforeEach, describe, expect, it } from "vitest";
import { createFixedClock } from "../../../shared/clock.ts";
import { createInMemoryRunRepository } from "../adapters/in-memory/in-memory-run-repository.ts";
import { permanentFailure, transientFailure } from "../domain/step-failure.ts";
import {
  createRecordingFailureAlert,
  createRecordingWait,
  createSequentialRunIds,
  type RecordingFailureAlert,
  testRetryPolicy,
} from "../testing/run-test-doubles.ts";
import {
  type CountingCrm,
  createCountingCrm,
  createSampleWorkflow,
} from "../testing/sample-workflow.ts";
import { createExecuteRun } from "./execute-run.ts";
import type { FailureAlert } from "./failure-alert.ts";
import { createResendRun } from "./resend-run.ts";
import { RunNotFoundError, RunNotResendableError, UnknownWorkflowError } from "./run-errors.ts";
import type { RunRepository } from "./run-repository.ts";
import { createStartRun } from "./start-run.ts";
import { createWorkflowRegistry } from "./workflow-registry.ts";

const clock = createFixedClock(new Date("2026-12-07T15:00:00.000Z"));
const leadRequest = {
  workflow: "sample-lead",
  triggerKey: "form-submission-41",
  input: { email: "jordan@example.com" },
};

describe("run lifecycle", () => {
  let repository: RunRepository;
  let crm: CountingCrm;
  let failureAlert: RecordingFailureAlert;

  beforeEach(() => {
    repository = createInMemoryRunRepository({ createRunId: createSequentialRunIds() });
    crm = createCountingCrm();
    failureAlert = createRecordingFailureAlert();
  });

  function useCases(alert: FailureAlert = failureAlert) {
    const workflows = createWorkflowRegistry([createSampleWorkflow(crm)]);
    const executeRun = createExecuteRun({
      repository,
      failureAlert: alert,
      clock,
      retryPolicy: testRetryPolicy,
      wait: createRecordingWait().wait,
      randomFraction: () => 0.5,
    });
    return {
      startRun: createStartRun({ repository, workflows, executeRun, clock }),
      resendRun: createResendRun({ repository, workflows, executeRun }),
    };
  }

  describe("starting a run", () => {
    it("runs every step and records the time saved", async () => {
      const outcome = await useCases().startRun(leadRequest);

      expect(outcome).toEqual({
        runId: "run-1",
        status: "succeeded",
        failureReason: null,
        duplicate: false,
      });
      expect(crm.calls).toEqual([
        "createContact jordan@example.com run-1:create-contact",
        "createDeal contact-1 run-1:create-deal",
      ]);
      await expect(repository.findRun("run-1")).resolves.toMatchObject({
        status: "succeeded",
        minutesSaved: 12,
        finishedAt: clock.now(),
      });
    });

    it("does not run the same event twice", async () => {
      const { startRun } = useCases();
      await startRun(leadRequest);

      const repeated = await startRun(leadRequest);

      expect(repeated).toMatchObject({ runId: "run-1", status: "succeeded", duplicate: true });
      expect(crm.calls).toHaveLength(2);
    });

    it("refuses a workflow that is not registered", async () => {
      await expect(
        useCases().startRun({ ...leadRequest, workflow: "unknown-workflow" }),
      ).rejects.toThrow(UnknownWorkflowError);
    });
  });

  describe("when a step fails", () => {
    it("moves the run to the dead-letter list with the step and reason, and alerts", async () => {
      crm.failDealsWith(permanentFailure("Property 'lead_source' does not exist"));

      const outcome = await useCases().startRun(leadRequest);

      expect(outcome).toMatchObject({
        status: "dead_lettered",
        failureReason: "Property 'lead_source' does not exist",
      });
      const deadLetters = await repository.listDeadLetters();
      expect(deadLetters).toEqual([
        expect.objectContaining({
          id: "run-1",
          failedStep: "create-deal",
          failureReason: "Property 'lead_source' does not exist",
        }),
      ]);
      expect(failureAlert.alertedRuns.map((run) => run.id)).toEqual(["run-1"]);
    });

    it("dead-letters a run whose stored input is invalid, with no failed step", async () => {
      const outcome = await useCases().startRun({
        ...leadRequest,
        input: { email: "not-an-email" },
      });

      expect(outcome.status).toBe("dead_lettered");
      await expect(repository.findRun("run-1")).resolves.toMatchObject({ failedStep: null });
      expect(crm.calls).toEqual([]);
    });

    it("keeps the run dead-lettered when the alert itself fails", async () => {
      crm.failDealsWith(permanentFailure("bad request"));
      const brokenAlert: FailureAlert = {
        runDeadLettered: async () => {
          throw transientFailure("Slack unavailable");
        },
      };

      const outcome = await useCases(brokenAlert).startRun(leadRequest);

      expect(outcome.status).toBe("dead_lettered");
      await expect(repository.listDeadLetters()).resolves.toHaveLength(1);
    });
  });

  describe("resending", () => {
    it("continues from the failed step without repeating the steps that succeeded", async () => {
      const { startRun, resendRun } = useCases();
      crm.failDealsWith(permanentFailure("Property 'lead_source' does not exist"));
      await startRun(leadRequest);
      crm.stopFailing();

      const outcome = await resendRun("run-1");

      expect(outcome).toEqual({ runId: "run-1", status: "succeeded", failureReason: null });
      expect(crm.calls).toEqual([
        "createContact jordan@example.com run-1:create-contact",
        "createDeal contact-1 run-1:create-deal",
        "createDeal contact-1 run-1:create-deal",
      ]);
      await expect(repository.listDeadLetters()).resolves.toEqual([]);
    });

    it("dead-letters the run again when the step still fails", async () => {
      const { startRun, resendRun } = useCases();
      crm.failDealsWith(permanentFailure("still broken"));
      await startRun(leadRequest);

      const outcome = await resendRun("run-1");

      expect(outcome).toMatchObject({ status: "dead_lettered", failureReason: "still broken" });
      expect(failureAlert.alertedRuns).toHaveLength(2);
    });

    it("refuses a run that is not dead-lettered", async () => {
      const { startRun, resendRun } = useCases();
      await startRun(leadRequest);

      await expect(resendRun("run-1")).rejects.toThrow(RunNotResendableError);
    });

    it("refuses a run that does not exist", async () => {
      await expect(useCases().resendRun("run-404")).rejects.toThrow(RunNotFoundError);
    });
  });
});
