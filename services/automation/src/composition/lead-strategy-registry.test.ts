import { describe, expect, it } from "vitest";
import { selectLeadStrategies } from "./lead-strategy-registry.ts";

describe("lead strategy registry", () => {
  it.each([
    ["weighted", "territory"],
    ["urgent-first", "single-rep"],
  ] as const)("selects %s scoring and %s routing by name", (scoring, routing) => {
    const strategies = selectLeadStrategies({ scoring, routing });

    expect(strategies.scoring.name).toBe(scoring);
    expect(strategies.routing.name).toBe(routing);
  });
});
