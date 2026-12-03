export type HealthStatus = "up" | "down";

export interface ProbeResult {
  readonly name: string;
  readonly status: HealthStatus;
  readonly reason?: string;
}

export interface HealthReport {
  readonly status: HealthStatus;
  readonly checkedAt: string;
  readonly probes: readonly ProbeResult[];
}

export function summarizeHealth(probes: readonly ProbeResult[], checkedAt: Date): HealthReport {
  const everyProbeIsUp = probes.every((probe) => probe.status === "up");
  return {
    status: everyProbeIsUp ? "up" : "down",
    checkedAt: checkedAt.toISOString(),
    probes,
  };
}
