import type { FastifyBaseLogger } from "fastify";
import type { RunStoreConfiguration } from "../configuration/configuration-schema.ts";
import { createDatabasePool } from "../database/create-database-pool.ts";
import { createPostgresHealthProbe } from "../modules/health/adapters/postgres-health-probe.ts";
import type { HealthProbe } from "../modules/health/application/health-probe.ts";
import { createInMemoryRunRepository } from "../modules/runs/adapters/in-memory/in-memory-run-repository.ts";
import { createPostgresRunRepository } from "../modules/runs/adapters/postgres/postgres-run-repository.ts";
import type { RunRepository } from "../modules/runs/application/run-repository.ts";

export interface RunStore {
  readonly repository: RunRepository;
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
