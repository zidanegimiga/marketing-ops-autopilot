import { afterAll, describe, expect, it } from "vitest";
import { buildAutomationService } from "./composition-root.ts";
import { loadConfiguration } from "./configuration/load-configuration.ts";

describe("buildAutomationService", () => {
  const service = buildAutomationService(
    loadConfiguration({ NODE_ENV: "test", LOG_LEVEL: "silent", RUN_STORE: "memory" }),
  );

  afterAll(async () => {
    await service.close();
  });

  it("serves the health route", async () => {
    const response = await service.inject({ method: "GET", url: "/health" });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ status: "up", probes: [] });
  });

  it("answers 404 for unknown routes", async () => {
    const response = await service.inject({ method: "GET", url: "/nothing-here" });

    expect(response.statusCode).toBe(404);
  });
});
