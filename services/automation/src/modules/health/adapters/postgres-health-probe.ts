import type { Pool } from "pg";
import type { HealthProbe } from "../application/health-probe.ts";

export function createPostgresHealthProbe(database: Pick<Pool, "query">): HealthProbe {
  return {
    name: "postgres",
    async check() {
      await database.query("select 1");
    },
  };
}
