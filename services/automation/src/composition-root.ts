import Fastify, { type FastifyInstance } from "fastify";
import type { Configuration } from "./configuration/configuration-schema.ts";
import { registerHealthRoutes } from "./modules/health/api/health-routes.ts";
import { createCheckHealth } from "./modules/health/application/check-health.ts";
import { createSystemClock } from "./shared/clock.ts";

// The only place where clients and adapters are created. Everything else
// receives what it needs as arguments.
export function buildAutomationService(configuration: Configuration): FastifyInstance {
  const server = Fastify({ logger: { level: configuration.logLevel } });
  const clock = createSystemClock();

  const checkHealth = createCheckHealth({ probes: [], clock });
  registerHealthRoutes(server, checkHealth);

  return server;
}
