import { describe, expect, it } from "vitest";
import { buildAutomationService } from "./composition-root.ts";
import { loadConfiguration } from "./configuration/load-configuration.ts";

function buildWith(environmentVariables: Record<string, string>) {
  return buildAutomationService(
    loadConfiguration({
      NODE_ENV: "test",
      LOG_LEVEL: "silent",
      WEBHOOK_SIGNING_SECRET: "test-signing-secret-0123456789abcdef",
      CONSOLE_API_TOKEN: "test-console-token-0123456789abcdef",
      ...environmentVariables,
    }),
  );
}

describe("buildAutomationService", () => {
  describe("with the memory run store", () => {
    it("serves the health route with no probes", async () => {
      const service = buildWith({ RUN_STORE: "memory" });

      const response = await service.inject({ method: "GET", url: "/health" });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({ status: "up", probes: [] });
      await service.close();
    });

    it("answers 404 for unknown routes", async () => {
      const service = buildWith({ RUN_STORE: "memory" });

      const response = await service.inject({ method: "GET", url: "/nothing-here" });

      expect(response.statusCode).toBe(404);
      await service.close();
    });
  });

  describe("with the postgres run store", () => {
    it("reports postgres down when the database cannot be reached", async () => {
      const service = buildWith({
        RUN_STORE: "postgres",
        DATABASE_URL: "postgres://autopilot@127.0.0.1:1/autopilot",
      });

      const response = await service.inject({ method: "GET", url: "/health" });

      expect(response.statusCode).toBe(503);
      expect(response.json()).toMatchObject({
        status: "down",
        probes: [{ name: "postgres", status: "down" }],
      });
      await service.close();
    });
  });
});
