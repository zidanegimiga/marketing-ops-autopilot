import { expect, it, vi } from "vitest";
import { buildAutomationService } from "./composition-root.ts";
import { loadConfiguration } from "./configuration/load-configuration.ts";
import { createInMemoryContentDraftRepository } from "./modules/content/adapters/in-memory/in-memory-content-draft-repository.ts";
import { createInMemoryKnowledgeRepository } from "./modules/knowledge/adapters/in-memory/in-memory-knowledge-repository.ts";
import { createInMemoryLeadReplyRepository } from "./modules/replies/adapters/in-memory/in-memory-lead-reply-repository.ts";
import { createInMemoryReportRepository } from "./modules/reporting/adapters/in-memory/in-memory-report-repository.ts";
import { createInMemoryRunRepository } from "./modules/runs/adapters/in-memory/in-memory-run-repository.ts";
import { interruptedRunReason } from "./modules/runs/application/recover-interrupted-runs.ts";
import { createCountingCrm, createSampleWorkflow } from "./modules/runs/testing/sample-workflow.ts";
import { createInMemoryFeedbackRepository } from "./modules/support/adapters/in-memory/in-memory-feedback-repository.ts";
import { testSigningSecret } from "./modules/webhooks/testing/signed-webhook-request.ts";

const consoleToken = "test-console-token-0123456789abcdef";
const authorized = { authorization: `Bearer ${consoleToken}` };

it("turns a run cut off by the last stop into a dead letter that resends from where it stopped", async () => {
  // What a crash leaves behind: a running run whose first step had succeeded.
  const repository = createInMemoryRunRepository();
  const { run } = await repository.startRun({
    workflow: "sample-lead",
    triggerKey: "form-submission-41",
    input: { email: "jordan@example.com" },
    startedAt: new Date(),
  });
  await repository.recordStepSucceeded({
    runId: run.id,
    name: "create-contact",
    idempotencyKey: `${run.id}:create-contact`,
    output: { contactId: "contact-1" },
    attempts: 1,
  });
  const crm = createCountingCrm();
  const service = buildAutomationService(
    loadConfiguration({
      NODE_ENV: "test",
      LOG_LEVEL: "silent",
      RUN_STORE: "memory",
      WEBHOOK_SIGNING_SECRET: testSigningSecret,
      CONSOLE_API_TOKEN: consoleToken,
    }),
    {
      workflows: [createSampleWorkflow(crm)],
      runStore: {
        repository,
        leadReplies: createInMemoryLeadReplyRepository(),
        reports: createInMemoryReportRepository(),
        knowledge: createInMemoryKnowledgeRepository(),
        contentDrafts: createInMemoryContentDraftRepository(),
        feedback: createInMemoryFeedbackRepository(),
        probes: [],
        close: async () => {},
      },
    },
  );
  const runUrl = `/api/console/runs/${run.id}`;
  const show = async () =>
    (await service.inject({ method: "GET", url: runUrl, headers: authorized })).json();

  await service.ready();
  const afterStart = await show();
  const resend = await service.inject({
    method: "POST",
    url: `${runUrl}/resend`,
    headers: authorized,
  });
  await vi.waitFor(async () => expect((await show()).run.status).toBe("succeeded"));
  await service.close();

  expect(afterStart.run).toMatchObject({
    status: "dead_lettered",
    failureReason: interruptedRunReason,
  });
  expect(resend.statusCode).toBe(202);
  expect(crm.calls).toEqual([`createDeal contact-1 ${run.id}:create-deal`]);
});
