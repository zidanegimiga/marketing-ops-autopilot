import type { RunStatus } from "../api/console-api.ts";

export const queryKeys = {
  summary: ["summary"] as const,
  runs: (status: RunStatus | null) => ["runs", status] as const,
  allRuns: ["runs"] as const,
  run: (runId: string) => ["run", runId] as const,
};
