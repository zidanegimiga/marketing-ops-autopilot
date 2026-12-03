import type { Clock } from "../../../shared/clock.ts";
import { type HealthReport, type ProbeResult, summarizeHealth } from "../domain/health-report.ts";
import type { HealthProbe } from "./health-probe.ts";

export type CheckHealth = () => Promise<HealthReport>;

export interface CheckHealthDependencies {
  readonly probes: readonly HealthProbe[];
  readonly clock: Clock;
}

export function createCheckHealth({ probes, clock }: CheckHealthDependencies): CheckHealth {
  return async function checkHealth() {
    const results = await Promise.all(probes.map(runProbe));
    return summarizeHealth(results, clock.now());
  };
}

async function runProbe(probe: HealthProbe): Promise<ProbeResult> {
  try {
    await probe.check();
    return { name: probe.name, status: "up" };
  } catch (error) {
    return { name: probe.name, status: "down", reason: describeFailure(error) };
  }
}

function describeFailure(error: unknown): string {
  return error instanceof Error ? error.message : "unknown failure";
}
