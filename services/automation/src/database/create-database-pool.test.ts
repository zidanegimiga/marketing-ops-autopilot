import { describe, expect, it } from "vitest";
import { createDatabasePool } from "./create-database-pool.ts";

const database = { url: "postgres://autopilot@127.0.0.1:1/autopilot", poolSize: 2 };

describe("createDatabasePool", () => {
  it("hands idle connection errors to the handler instead of crashing", async () => {
    const receivedErrors: Error[] = [];
    const pool = createDatabasePool(database, {
      onIdleConnectionError: (error) => receivedErrors.push(error),
    });

    pool.emit("error", new Error("terminating connection due to administrator command"));

    expect(receivedErrors.map((error) => error.message)).toEqual([
      "terminating connection due to administrator command",
    ]);
    await pool.end();
  });
});
