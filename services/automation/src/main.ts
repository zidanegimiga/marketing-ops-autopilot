import type { FastifyInstance } from "fastify";
import { buildAutomationService } from "./composition-root.ts";
import { ConfigurationError, loadConfiguration } from "./configuration/load-configuration.ts";

async function start(): Promise<void> {
  const configuration = loadConfiguration(process.env);
  const service = buildAutomationService(configuration);
  closeOnShutdownSignals(service);
  await service.listen({ host: configuration.http.host, port: configuration.http.port });
}

function closeOnShutdownSignals(service: FastifyInstance): void {
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.once(signal, () => {
      service.log.info({ signal }, "shutting down");
      void service.close();
    });
  }
}

function reportStartupFailure(error: unknown): void {
  const message = error instanceof ConfigurationError ? error.message : String(error);
  console.error(`Automation service failed to start.\n${message}`);
  process.exitCode = 1;
}

start().catch(reportStartupFailure);
