import { describe, expect, it } from "vitest";
import { createFixedClock } from "../../../shared/clock.ts";
import { createCheckHealth } from "./check-health.ts";
import type { HealthProbe } from "./health-probe.ts";

const clock = createFixedClock(new Date("2026-12-07T07:00:00.000Z"));

function reachableProbe(name: string): HealthProbe {
  return { name, check: async () => {} };
}

function unreachableProbe(name: string, reason: unknown): HealthProbe {
  return {
    name,
    check: async () => {
      throw reason;
    },
  };
}

describe("checkHealth", () => {
  it("reports up with the clock's time when every probe answers", async () => {
    const checkHealth = createCheckHealth({
      probes: [reachableProbe("postgres"), reachableProbe("model")],
      clock,
    });

    await expect(checkHealth()).resolves.toEqual({
      status: "up",
      checkedAt: "2026-12-07T07:00:00.000Z",
      probes: [
        { name: "postgres", status: "up" },
        { name: "model", status: "up" },
      ],
    });
  });

  it("reports down with the reason when a probe fails", async () => {
    const checkHealth = createCheckHealth({
      probes: [reachableProbe("postgres"), unreachableProbe("model", new Error("timed out"))],
      clock,
    });

    const report = await checkHealth();

    expect(report.status).toBe("down");
    expect(report.probes).toContainEqual({ name: "model", status: "down", reason: "timed out" });
  });

  it("still reports when a probe throws something that is not an Error", async () => {
    const checkHealth = createCheckHealth({
      probes: [unreachableProbe("model", "socket closed")],
      clock,
    });

    const report = await checkHealth();

    expect(report.probes).toEqual([{ name: "model", status: "down", reason: "unknown failure" }]);
  });
});
