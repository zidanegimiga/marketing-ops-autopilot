import { afterAll, beforeAll, expect, it } from "vitest";
import {
  createTestDatabase,
  type TestDatabase,
} from "../../../../database/testing/test-database.ts";
import { createFixedClock } from "../../../../shared/clock.ts";
import { createExecuteRun } from "../../application/execute-run.ts";
import { createResendRun } from "../../application/resend-run.ts";
import { createStartRun } from "../../application/start-run.ts";
import { createWorkflowRegistry } from "../../application/workflow-registry.ts";
import { permanentFailure } from "../../domain/step-failure.ts";
import {
  createRecordingFailureAlert,
  createRecordingWait,
  testRetryPolicy,
} from "../../testing/run-test-doubles.ts";
import { createCountingCrm, createSampleWorkflow } from "../../testing/sample-workflow.ts";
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
  const startRun = createStartRun({ repository, workflows, executeRun, clock });
  const resendRun = createResendRun({ repository, workflows, executeRun });

  crm.failDealsWith(permanentFailure("Property 'lead_source' does not exist"));
  const failed = await startRun({
    workflow: "sample-lead",
    triggerKey: "form-submission-41",
    input: { email: "jordan@example.com" },
  });
  expect(failed.status).toBe("dead_lettered");
  await expect(repository.listDeadLetters()).resolves.toHaveLength(1);

  crm.stopFailing();
  const resent = await resendRun(failed.runId);

  expect(resent.status).toBe("succeeded");
  expect(crm.calls.filter((call) => call.startsWith("createContact"))).toHaveLength(1);
  await expect(repository.listDeadLetters()).resolves.toEqual([]);
  await expect(repository.findRun(failed.runId)).resolves.toMatchObject({
    status: "succeeded",
    minutesSaved: 12,
  });
});
