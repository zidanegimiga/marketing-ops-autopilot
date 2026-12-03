import { describe, expect, it } from "vitest";
import { summarizeHealth } from "./health-report.ts";

const checkedAt = new Date("2026-12-07T07:00:00.000Z");

describe("summarizeHealth", () => {
  it("is up when there are no probes", () => {
    expect(summarizeHealth([], checkedAt)).toEqual({
      status: "up",
      checkedAt: "2026-12-07T07:00:00.000Z",
      probes: [],
    });
  });

  it("is up when every probe is up", () => {
    const report = summarizeHealth(
      [
        { name: "postgres", status: "up" },
        { name: "model", status: "up" },
      ],
      checkedAt,
    );

    expect(report.status).toBe("up");
  });

  it("is down when any probe is down", () => {
    const report = summarizeHealth(
      [
        { name: "postgres", status: "up" },
        { name: "model", status: "down", reason: "connection refused" },
      ],
      checkedAt,
    );

    expect(report.status).toBe("down");
    expect(report.probes).toHaveLength(2);
  });
});
