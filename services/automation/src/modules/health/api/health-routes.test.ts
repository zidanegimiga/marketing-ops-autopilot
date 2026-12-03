import Fastify from "fastify";
import { describe, expect, it } from "vitest";
import type { CheckHealth } from "../application/check-health.ts";
import type { HealthReport } from "../domain/health-report.ts";
import { registerHealthRoutes } from "./health-routes.ts";

function serverReturning(report: HealthReport) {
  const server = Fastify();
  const checkHealth: CheckHealth = async () => report;
  registerHealthRoutes(server, checkHealth);
  return server;
}

describe("GET /health", () => {
  it("answers 200 with the report when the service is up", async () => {
    const report: HealthReport = {
      status: "up",
      checkedAt: "2026-12-07T07:00:00.000Z",
      probes: [],
    };

    const response = await serverReturning(report).inject({ method: "GET", url: "/health" });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(report);
  });

  it("answers 503 when a dependency is down", async () => {
    const report: HealthReport = {
      status: "down",
      checkedAt: "2026-12-07T07:00:00.000Z",
      probes: [{ name: "postgres", status: "down", reason: "connection refused" }],
    };

    const response = await serverReturning(report).inject({ method: "GET", url: "/health" });

    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual(report);
  });
});
