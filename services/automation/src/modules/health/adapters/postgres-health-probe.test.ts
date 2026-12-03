import type { Pool } from "pg";
import { describe, expect, it } from "vitest";
import { createPostgresHealthProbe } from "./postgres-health-probe.ts";

function databaseAnswering(query: () => Promise<unknown>): Pick<Pool, "query"> {
  return { query } as unknown as Pick<Pool, "query">;
}

describe("postgres health probe", () => {
  it("passes when the database answers", async () => {
    const probe = createPostgresHealthProbe(databaseAnswering(async () => ({ rows: [] })));

    expect(probe.name).toBe("postgres");
    await expect(probe.check()).resolves.toBeUndefined();
  });

  it("fails with the database error", async () => {
    const probe = createPostgresHealthProbe(
      databaseAnswering(async () => {
        throw new Error("connect ECONNREFUSED 127.0.0.1:5432");
      }),
    );

    await expect(probe.check()).rejects.toThrow("ECONNREFUSED");
  });
});
