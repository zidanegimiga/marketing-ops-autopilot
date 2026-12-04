import Fastify, { type FastifyInstance } from "fastify";
import { createCrm } from "./composition/crm-registry.ts";
import { createEmailSender } from "./composition/email-sender-registry.ts";
import { createEmbedder } from "./composition/embedder-registry.ts";
import { selectLeadStrategies } from "./composition/lead-strategy-registry.ts";
import { createMarketingSources } from "./composition/marketing-source-registry.ts";
import { createModelProvider } from "./composition/model-provider-registry.ts";
import { createPostScheduler } from "./composition/post-scheduler-registry.ts";
import { createReportSheet } from "./composition/report-sheet-registry.ts";
import { createRunStore, type RunStore } from "./composition/run-store-registry.ts";
import { createTeamChat } from "./composition/team-chat-registry.ts";
import { createWorkflowDefinitions } from "./composition/workflow-definitions.ts";
import type { Configuration } from "./configuration/configuration-schema.ts";
import { registerConsoleRoutes } from "./modules/console/api/console-routes.ts";
import {
  contentInteractionIds,
  createHandleContentInteraction,
} from "./modules/content/application/handle-content-interaction.ts";
import { registerHealthRoutes } from "./modules/health/api/health-routes.ts";
import { createCheckHealth } from "./modules/health/application/check-health.ts";
import { createKnowledgeBase } from "./modules/knowledge/application/knowledge-base.ts";
import type { Embedder } from "./modules/models/application/embedder.ts";
import { createGenerateStructured } from "./modules/models/application/generate-structured.ts";
import type { ModelProvider } from "./modules/models/application/model-provider.ts";
import { createIntervalSweeper } from "./modules/replies/adapters/in-process/interval-sweeper.ts";
import {
  createHandleReplyInteraction,
  replyInteractionIds,
} from "./modules/replies/application/handle-reply-interaction.ts";
import { createSweepDueReplies } from "./modules/replies/application/sweep-due-replies.ts";
import { createInProcessRunScheduler } from "./modules/runs/adapters/in-process/in-process-run-scheduler.ts";
import { createLoggingFailureAlert } from "./modules/runs/adapters/logging/logging-failure-alert.ts";
import { createAcceptRun } from "./modules/runs/application/accept-run.ts";
import { createExecuteRun } from "./modules/runs/application/execute-run.ts";
import { createRecoverInterruptedRuns } from "./modules/runs/application/recover-interrupted-runs.ts";
import { createResendRun } from "./modules/runs/application/resend-run.ts";
import type { WorkflowDefinition } from "./modules/runs/application/workflow-definition.ts";
import { createWorkflowRegistry } from "./modules/runs/application/workflow-registry.ts";
import { defaultRetryPolicy } from "./modules/runs/domain/retry-policy.ts";
import {
  createHandleFeedbackInteraction,
  feedbackInteractionIds,
} from "./modules/support/application/handle-feedback-interaction.ts";
import { registerSlackInteractionRoutes } from "./modules/team-chat/adapters/slack/slack-interaction-routes.ts";
import { createInteractionChain } from "./modules/team-chat/application/interaction-chain.ts";
import { registerWebhookRoutes } from "./modules/webhooks/api/webhook-routes.ts";
import { createSystemClock } from "./shared/clock.ts";
import { createMathRandomFraction } from "./shared/random-fraction.ts";
import { createTimerWait } from "./shared/wait.ts";

export interface AutomationServiceOptions {
  // Replaces the registered workflows. Tests use it to run sample workflows.
  readonly workflows?: readonly WorkflowDefinition[];
  // Replaces the configured model. Tests use it to give scripted answers.
  readonly modelProvider?: ModelProvider;
  // Replaces the configured embedder. Tests use it to embed without a model.
  readonly embedder?: Embedder;
  // Replaces the global fetch for vendor calls. Tests use it to fake vendors.
  readonly fetch?: typeof fetch;
  // Replaces the configured store. Tests use it to start from stored runs.
  readonly runStore?: RunStore;
}

// The only place where clients and adapters are created. Everything else
// receives what it needs as arguments.
export function buildAutomationService(
  configuration: Configuration,
  options: AutomationServiceOptions = {},
): FastifyInstance {
  const server = Fastify({ logger: { level: configuration.logLevel } });
  const fetch = options.fetch ?? globalThis.fetch;
  const clock = createSystemClock();
  const runStore =
    options.runStore ?? createRunStore(configuration.runStore, { logger: server.log });
  const modelProvider =
    options.modelProvider ?? createModelProvider(configuration.model, { fetch });
  const knowledge = createKnowledgeBase({
    repository: runStore.knowledge,
    embedder: options.embedder ?? createEmbedder(configuration.embeddings, { fetch }),
    clock,
  });
  const teamChat = createTeamChat(configuration.teamChat, { fetch, logger: server.log });
  const workflows = createWorkflowRegistry(
    options.workflows ??
      createWorkflowDefinitions({
        generateStructured: createGenerateStructured(modelProvider),
        leadStrategies: selectLeadStrategies(configuration.leads),
        crm: createCrm(configuration.crm, { fetch }),
        teamChat,
        emailSender: createEmailSender(configuration.email, { fetch, logger: server.log }),
        leadReplies: runStore.leadReplies,
        escalationMinutes: configuration.replies.escalationMinutes,
        marketingSources: createMarketingSources(configuration.reporting.marketingData),
        reports: runStore.reports,
        reportSheet: createReportSheet(configuration.reporting.sheet, { fetch, clock }),
        knowledge,
        contentDrafts: runStore.contentDrafts,
        feedback: runStore.feedback,
        postScheduler: createPostScheduler(configuration.postScheduler, {
          fetch,
          logger: server.log,
        }),
        timeZone: configuration.reporting.timeZone,
        clock,
      }),
  );

  const failureAlert = createLoggingFailureAlert(server.log);
  const executeRun = createExecuteRun({
    repository: runStore.repository,
    failureAlert,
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

  const escalationSweeper = createIntervalSweeper(
    createSweepDueReplies({ repository: runStore.leadReplies, acceptRun, clock }),
    {
      intervalMilliseconds: configuration.replies.escalationCheckMilliseconds,
      onError: (error) => server.log.error({ err: error }, "escalation check failed"),
    },
  );

  const recoverInterruptedRuns = createRecoverInterruptedRuns({
    repository: runStore.repository,
    failureAlert,
    clock,
  });

  // Runs left behind by a stopped process become dead letters before any new
  // run starts, so they can be resent from the console.
  server.addHook("onReady", async () => {
    // A store that cannot be reached must not stop the service from starting:
    // the health route is how that gets reported. The runs are moved on the
    // next start instead.
    try {
      const recovered = await recoverInterruptedRuns();
      if (recovered > 0) {
        server.log.warn(
          { runs: recovered },
          "runs interrupted by the last stop moved to dead letters",
        );
      }
    } catch (error) {
      server.log.error({ err: error }, "could not check for runs interrupted by the last stop");
    }
    escalationSweeper.start();
  });
  // Runs in progress finish before the database connection closes.
  server.addHook("onClose", async () => {
    await escalationSweeper.stop();
    await scheduler.drain();
    await runStore.close();
  });

  registerHealthRoutes(server, createCheckHealth({ probes: runStore.probes, clock }));
  registerWebhookRoutes(server, {
    acceptRun,
    signingSecret: configuration.webhooks.signingSecret,
    clock,
  });
  registerConsoleRoutes(server, {
    token: configuration.console.token,
    repository: runStore.repository,
    resendRun: createResendRun({ repository: runStore.repository, workflows, scheduler }),
    clock,
    timeZone: configuration.console.timeZone,
  });
  if (configuration.teamChat.adapter === "slack") {
    registerSlackInteractionRoutes(server, {
      signingSecret: configuration.teamChat.signingSecret,
      clock,
      handle: createInteractionChain([
        {
          ids: replyInteractionIds,
          handle: createHandleReplyInteraction({
            acceptRun,
            repository: runStore.leadReplies,
            teamChat,
          }),
        },
        {
          ids: contentInteractionIds,
          handle: createHandleContentInteraction({
            acceptRun,
            drafts: runStore.contentDrafts,
            teamChat,
          }),
        },
        {
          ids: feedbackInteractionIds,
          handle: createHandleFeedbackInteraction({
            acceptRun,
            feedback: runStore.feedback,
            teamChat,
          }),
        },
      ]),
    });
  }

  return server;
}
