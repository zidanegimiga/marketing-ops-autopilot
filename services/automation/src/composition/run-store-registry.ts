import type { FastifyBaseLogger } from "fastify";
import type { RunStoreConfiguration } from "../configuration/configuration-schema.ts";
import { createDatabasePool } from "../database/create-database-pool.ts";
import { createInMemoryContentDraftRepository } from "../modules/content/adapters/in-memory/in-memory-content-draft-repository.ts";
import { createPostgresContentDraftRepository } from "../modules/content/adapters/postgres/postgres-content-draft-repository.ts";
import type { ContentDraftRepository } from "../modules/content/application/content-draft-repository.ts";
import { createPostgresHealthProbe } from "../modules/health/adapters/postgres-health-probe.ts";
import type { HealthProbe } from "../modules/health/application/health-probe.ts";
import { createInMemoryKnowledgeRepository } from "../modules/knowledge/adapters/in-memory/in-memory-knowledge-repository.ts";
import { createPostgresKnowledgeRepository } from "../modules/knowledge/adapters/postgres/postgres-knowledge-repository.ts";
import type { KnowledgeRepository } from "../modules/knowledge/application/knowledge-repository.ts";
import { createInMemoryLeadReplyRepository } from "../modules/replies/adapters/in-memory/in-memory-lead-reply-repository.ts";
import { createPostgresLeadReplyRepository } from "../modules/replies/adapters/postgres/postgres-lead-reply-repository.ts";
import type { LeadReplyRepository } from "../modules/replies/application/lead-reply-repository.ts";
import { createInMemoryReportRepository } from "../modules/reporting/adapters/in-memory/in-memory-report-repository.ts";
import { createPostgresReportRepository } from "../modules/reporting/adapters/postgres/postgres-report-repository.ts";
import type { ReportRepository } from "../modules/reporting/application/report-repository.ts";
import { createInMemoryRunRepository } from "../modules/runs/adapters/in-memory/in-memory-run-repository.ts";
import { createPostgresRunRepository } from "../modules/runs/adapters/postgres/postgres-run-repository.ts";
import type { RunRepository } from "../modules/runs/application/run-repository.ts";
import { createInMemoryFeedbackRepository } from "../modules/support/adapters/in-memory/in-memory-feedback-repository.ts";
import { createPostgresFeedbackRepository } from "../modules/support/adapters/postgres/postgres-feedback-repository.ts";
import type { FeedbackRepository } from "../modules/support/application/feedback-repository.ts";

// Everything the service stores, in one place so it shares one database pool.
export interface RunStore {
  readonly repository: RunRepository;
  readonly leadReplies: LeadReplyRepository;
  readonly reports: ReportRepository;
  readonly knowledge: KnowledgeRepository;
  readonly contentDrafts: ContentDraftRepository;
  readonly feedback: FeedbackRepository;
  readonly probes: readonly HealthProbe[];
  close(): Promise<void>;
}

export interface RunStoreDependencies {
  readonly logger: FastifyBaseLogger;
}

type RunStoreAdapter = RunStoreConfiguration["adapter"];

type RunStoreFactories = {
  readonly [Adapter in RunStoreAdapter]: (
    configuration: Extract<RunStoreConfiguration, { adapter: Adapter }>,
    dependencies: RunStoreDependencies,
  ) => RunStore;
};

const runStoreFactories: RunStoreFactories = {
  memory: () => ({
    repository: createInMemoryRunRepository(),
    leadReplies: createInMemoryLeadReplyRepository(),
    reports: createInMemoryReportRepository(),
    knowledge: createInMemoryKnowledgeRepository(),
    contentDrafts: createInMemoryContentDraftRepository(),
    feedback: createInMemoryFeedbackRepository(),
    probes: [],
    close: async () => {},
  }),
  postgres: ({ database }, { logger }) => {
    const pool = createDatabasePool(database, {
      onIdleConnectionError: (error) =>
        logger.warn({ err: error }, "idle database connection failed"),
    });
    return {
      repository: createPostgresRunRepository(pool),
      leadReplies: createPostgresLeadReplyRepository(pool),
      reports: createPostgresReportRepository(pool),
      knowledge: createPostgresKnowledgeRepository(pool),
      contentDrafts: createPostgresContentDraftRepository(pool),
      feedback: createPostgresFeedbackRepository(pool),
      probes: [createPostgresHealthProbe(pool)],
      close: () => pool.end(),
    };
  },
};

export function createRunStore(
  configuration: RunStoreConfiguration,
  dependencies: RunStoreDependencies,
): RunStore {
  // The mapped type above ties each adapter name to its own configuration;
  // TypeScript cannot follow that link through the lookup, hence the widening.
  const factory = runStoreFactories[configuration.adapter] as (
    configuration: RunStoreConfiguration,
    dependencies: RunStoreDependencies,
  ) => RunStore;
  return factory(configuration, dependencies);
}
