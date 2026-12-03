import Fastify, { type FastifyInstance } from "fastify";
import { createRunStore } from "./composition/run-store-registry.ts";
import { createWorkflowDefinitions } from "./composition/workflow-definitions.ts";
import type { Configuration } from "./configuration/configuration-schema.ts";
import { registerHealthRoutes } from "./modules/health/api/health-routes.ts";
import { createCheckHealth } from "./modules/health/application/check-health.ts";
import { createInProcessRunScheduler } from "./modules/runs/adapters/in-process/in-process-run-scheduler.ts";
import { createLoggingFailureAlert } from "./modules/runs/adapters/logging/logging-failure-alert.ts";
import { createAcceptRun } from "./modules/runs/application/accept-run.ts";
import { createExecuteRun } from "./modules/runs/application/execute-run.ts";
import type { WorkflowDefinition } from "./modules/runs/application/workflow-definition.ts";
import { createWorkflowRegistry } from "./modules/runs/application/workflow-registry.ts";
import { defaultRetryPolicy } from "./modules/runs/domain/retry-policy.ts";
import { registerWebhookRoutes } from "./modules/webhooks/api/webhook-routes.ts";
import { createSystemClock } from "./shared/clock.ts";
import { createMathRandomFraction } from "./shared/random-fraction.ts";
import { createTimerWait } from "./shared/wait.ts";

export interface AutomationServiceOptions {
  // Replaces the registered workflows. Tests use it to run sample workflows.
  readonly workflows?: readonly WorkflowDefinition[];
}

// The only place where clients and adapters are created. Everything else
// receives what it needs as arguments.
export function buildAutomationService(
  configuration: Configuration,
  options: AutomationServiceOptions = {},
): FastifyInstance {
  const server = Fastify({ logger: { level: configuration.logLevel } });
  const clock = createSystemClock();
  const runStore = createRunStore(configuration.runStore, { logger: server.log });
  const workflows = createWorkflowRegistry(options.workflows ?? createWorkflowDefinitions());

  const executeRun = createExecuteRun({
    repository: runStore.repository,
    failureAlert: createLoggingFailureAlert(server.log),
    clock,
    retryPolicy: defaultRetryPolicy,
    wait: createTimerWait(),
    randomFraction: createMathRandomFraction(),
  });
  const scheduler = createInProcessRunScheduler({
    executeRun,
    onUnexpectedError: (error, run) =>
      server.log.error({ err: error, runId: run.id }, "run stopped without being recorded"),
  });
  const acceptRun = createAcceptRun({
    repository: runStore.repository,
    workflows,
    scheduler,
    clock,
  });

  // Runs in progress finish before the database connection closes.
  server.addHook("onClose", async () => {
    await scheduler.drain();
    await runStore.close();
  });

  registerHealthRoutes(server, createCheckHealth({ probes: runStore.probes, clock }));
  registerWebhookRoutes(server, {
    acceptRun,
    signingSecret: configuration.webhooks.signingSecret,
    clock,
  });

  return server;
}
