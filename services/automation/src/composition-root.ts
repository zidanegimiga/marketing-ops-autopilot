import Fastify, { type FastifyInstance } from "fastify";
import { createRunStore } from "./composition/run-store-registry.ts";
import type { Configuration } from "./configuration/configuration-schema.ts";
import { registerHealthRoutes } from "./modules/health/api/health-routes.ts";
import { createCheckHealth } from "./modules/health/application/check-health.ts";
import { createSystemClock } from "./shared/clock.ts";

// The only place where clients and adapters are created. Everything else
// receives what it needs as arguments.
export function buildAutomationService(configuration: Configuration): FastifyInstance {
  const server = Fastify({ logger: { level: configuration.logLevel } });
  const clock = createSystemClock();
  const runStore = createRunStore(configuration.runStore, { logger: server.log });
  server.addHook("onClose", () => runStore.close());

  const checkHealth = createCheckHealth({ probes: runStore.probes, clock });
  registerHealthRoutes(server, checkHealth);

  return server;
}
