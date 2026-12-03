import type { FastifyInstance } from "fastify";
import type { CheckHealth } from "../application/check-health.ts";

export function registerHealthRoutes(server: FastifyInstance, checkHealth: CheckHealth): void {
  server.get("/health", async (_request, reply) => {
    const report = await checkHealth();
    const statusCode = report.status === "up" ? 200 : 503;
    return reply.code(statusCode).send(report);
  });
}
