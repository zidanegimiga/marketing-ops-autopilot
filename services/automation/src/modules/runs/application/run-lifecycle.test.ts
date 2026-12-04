import { beforeEach, describe, expect, it } from "vitest";
import { createFixedClock } from "../../../shared/clock.ts";
import { createInMemoryRunRepository } from "../adapters/in-memory/in-memory-run-repository.ts";
import {
  createInProcessRunScheduler,
  type InProcessRunScheduler,
} from "../adapters/in-process/in-process-run-scheduler.ts";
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
import { createAcceptRun } from "./accept-run.ts";
import { createExecuteRun } from "./execute-run.ts";
import type { FailureAlert } from "./failure-alert.ts";
import { createResendRun } from "./resend-run.ts";
import {
  InvalidWorkflowInputError,
  RunNotFoundError,
  RunNotResendableError,
  UnknownWorkflowError,
} from "./run-errors.ts";
import type { RunRepository } from "./run-repository.ts";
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
  let scheduler: InProcessRunScheduler;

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
    scheduler = createInProcessRunScheduler({
      executeRun,
      onUnexpectedError: (error) => {
        throw error;
      },
    });
    return {
      acceptRun: createAcceptRun({ repository, workflows, scheduler, clock }),
      resendRun: createResendRun({ repository, workflows, scheduler }),
    };
  }

  async function acceptAndFinish(acceptRun: ReturnType<typeof useCases>["acceptRun"]) {
    const outcome = await acceptRun(leadRequest);
    await scheduler.drain();
    return outcome;
  }

  describe("accepting a run", () => {
    it("records the run and answers before the steps have run", async () => {
      const outcome = await useCases().acceptRun(leadRequest);

      expect(outcome).toEqual({ runId: "run-1", status: "running", duplicate: false });
      expect(scheduler.pendingCount).toBe(1);
      await scheduler.drain();
    });

    it("runs every step in the background and records the time saved", async () => {
      await acceptAndFinish(useCases().acceptRun);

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
      const { acceptRun } = useCases();
      await acceptAndFinish(acceptRun);

      const repeated = await acceptAndFinish(acceptRun);

      expect(repeated).toEqual({ runId: "run-1", status: "succeeded", duplicate: true });
      expect(crm.calls).toHaveLength(2);
    });

    it("refuses a workflow that is not registered", async () => {
      await expect(
        useCases().acceptRun({ ...leadRequest, workflow: "unknown-workflow" }),
      ).rejects.toThrow(UnknownWorkflowError);
    });

    it("refuses invalid input without recording a run or repeating the value", async () => {
      const result = useCases().acceptRun({ ...leadRequest, input: { email: "not-an-email" } });

      await expect(result).rejects.toThrow(InvalidWorkflowInputError);
      await expect(result).rejects.toMatchObject({
        problems: [expect.stringMatching(/^email: /)],
      });
      await expect(result).rejects.not.toMatchObject({
        problems: [expect.stringContaining("not-an-email")],
      });
      expect(scheduler.pendingCount).toBe(0);
      await expect(repository.listDeadLetters()).resolves.toEqual([]);
    });
  });

  describe("when a step fails", () => {
    it("moves the run to the dead-letter list with the step and reason, and alerts", async () => {
      crm.failDealsWith(permanentFailure("Property 'lead_source' does not exist"));

      await acceptAndFinish(useCases().acceptRun);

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

    it("keeps the run dead-lettered when the alert itself fails", async () => {
      crm.failDealsWith(permanentFailure("bad request"));
      const brokenAlert: FailureAlert = {
        runDeadLettered: async () => {
          throw transientFailure("Slack unavailable");
        },
      };

      await acceptAndFinish(useCases(brokenAlert).acceptRun);

      await expect(repository.listDeadLetters()).resolves.toHaveLength(1);
    });
  });

  describe("resending", () => {
    it("continues from the failed step without repeating the steps that succeeded", async () => {
      const { acceptRun, resendRun } = useCases();
      crm.failDealsWith(permanentFailure("Property 'lead_source' does not exist"));
      await acceptAndFinish(acceptRun);
      crm.stopFailing();

      const outcome = await resendRun("run-1");
      await scheduler.drain();

      expect(outcome).toEqual({ runId: "run-1", status: "running" });
      await expect(repository.findRun("run-1")).resolves.toMatchObject({ status: "succeeded" });
      expect(crm.calls).toEqual([
        "createContact jordan@example.com run-1:create-contact",
        "createDeal contact-1 run-1:create-deal",
        "createDeal contact-1 run-1:create-deal",
      ]);
      await expect(repository.listDeadLetters()).resolves.toEqual([]);
    });

    it("dead-letters the run again when the step still fails", async () => {
      const { acceptRun, resendRun } = useCases();
      crm.failDealsWith(permanentFailure("still broken"));
      await acceptAndFinish(acceptRun);

      await resendRun("run-1");
      await scheduler.drain();

      await expect(repository.findRun("run-1")).resolves.toMatchObject({
        status: "dead_lettered",
        failureReason: "still broken",
      });
      expect(failureAlert.alertedRuns).toHaveLength(2);
    });

    it("refuses a run that is not dead-lettered", async () => {
      const { acceptRun, resendRun } = useCases();
      await acceptAndFinish(acceptRun);

      await expect(resendRun("run-1")).rejects.toThrow(RunNotResendableError);
    });

    it("resends once when Resend is pressed twice", async () => {
      const { acceptRun, resendRun } = useCases();
      crm.failDealsWith(permanentFailure("Property 'lead_source' does not exist"));
      await acceptAndFinish(acceptRun);
      crm.stopFailing();

      const results = await Promise.allSettled([resendRun("run-1"), resendRun("run-1")]);
      await scheduler.drain();

      expect(results.map(({ status }) => status).sort()).toEqual(["fulfilled", "rejected"]);
      expect(crm.calls.filter((call) => call.startsWith("createDeal"))).toHaveLength(2);
    });

    it("refuses a run that does not exist", async () => {
      await expect(useCases().resendRun("run-404")).rejects.toThrow(RunNotFoundError);
    });
  });
});
