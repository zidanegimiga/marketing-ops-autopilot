import { afterAll, beforeAll, expect, it } from "vitest";
import {
  createTestDatabase,
  type TestDatabase,
} from "../../../../database/testing/test-database.ts";
import { createFixedClock } from "../../../../shared/clock.ts";
import { createAcceptRun } from "../../application/accept-run.ts";
import { createExecuteRun } from "../../application/execute-run.ts";
import { createResendRun } from "../../application/resend-run.ts";
import { createWorkflowRegistry } from "../../application/workflow-registry.ts";
import { permanentFailure } from "../../domain/step-failure.ts";
import {
  createRecordingFailureAlert,
  createRecordingWait,
  testRetryPolicy,
} from "../../testing/run-test-doubles.ts";
import { createCountingCrm, createSampleWorkflow } from "../../testing/sample-workflow.ts";
import { createInProcessRunScheduler } from "../in-process/in-process-run-scheduler.ts";
import { createPostgresRunRepository } from "./postgres-run-repository.ts";

let database: TestDatabase;

beforeAll(async () => {
  database = await createTestDatabase();
  await database.migrate();
});

afterAll(async () => {
  await database.drop();
});

it("fails on a renamed CRM field, then resends without creating the contact twice", async () => {
  const repository = createPostgresRunRepository(database.pool);
  const crm = createCountingCrm();
  const clock = createFixedClock(new Date("2026-12-07T15:00:00.000Z"));
  const workflows = createWorkflowRegistry([createSampleWorkflow(crm)]);
  const executeRun = createExecuteRun({
    repository,
    failureAlert: createRecordingFailureAlert(),
    clock,
    retryPolicy: testRetryPolicy,
    wait: createRecordingWait().wait,
    randomFraction: () => 0.5,
  });
  const scheduler = createInProcessRunScheduler({
    executeRun,
    onUnexpectedError: (error) => {
      throw error;
    },
  });
  const acceptRun = createAcceptRun({ repository, workflows, scheduler, clock });
  const resendRun = createResendRun({ repository, workflows, scheduler });

  crm.failDealsWith(permanentFailure("Property 'lead_source' does not exist"));
  const failed = await acceptRun({
    workflow: "sample-lead",
    triggerKey: "form-submission-41",
    input: { email: "jordan@example.com" },
  });
  await scheduler.drain();
  await expect(repository.findRun(failed.runId)).resolves.toMatchObject({
    status: "dead_lettered",
  });
  await expect(repository.listDeadLetters()).resolves.toHaveLength(1);

  crm.stopFailing();
  const resent = await resendRun(failed.runId);
  await scheduler.drain();

  expect(resent.status).toBe("running");
  expect(crm.calls.filter((call) => call.startsWith("createContact"))).toHaveLength(1);
  await expect(repository.listDeadLetters()).resolves.toEqual([]);
  await expect(repository.findRun(failed.runId)).resolves.toMatchObject({
    status: "succeeded",
    minutesSaved: 12,
  });
});
