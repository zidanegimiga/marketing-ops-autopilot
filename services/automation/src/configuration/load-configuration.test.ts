import { describe, expect, it } from "vitest";
import { ConfigurationError, loadConfiguration } from "./load-configuration.ts";

const databaseUrl = "postgres://autopilot:local-only@127.0.0.1:5432/autopilot";

function captureConfigurationError(action: () => unknown): ConfigurationError {
  try {
    action();
  } catch (error) {
    if (error instanceof ConfigurationError) {
      return error;
    }
    throw error;
  }
  throw new Error("Expected a ConfigurationError");
}

describe("loadConfiguration", () => {
  it("applies defaults when only the database is set", () => {
    expect(loadConfiguration({ DATABASE_URL: databaseUrl })).toEqual({
      environment: "development",
      http: { host: "127.0.0.1", port: 3000 },
      logLevel: "info",
      runStore: { adapter: "postgres", database: { url: databaseUrl, poolSize: 10 } },
    });
  });

  it("reads and converts values from the environment", () => {
    const configuration = loadConfiguration({
      NODE_ENV: "production",
      HTTP_HOST: "0.0.0.0",
      HTTP_PORT: "8080",
      LOG_LEVEL: "warn",
      DATABASE_URL: databaseUrl,
      DATABASE_POOL_SIZE: "4",
    });

    expect(configuration).toEqual({
      environment: "production",
      http: { host: "0.0.0.0", port: 8080 },
      logLevel: "warn",
      runStore: { adapter: "postgres", database: { url: databaseUrl, poolSize: 4 } },
    });
  });

  it("treats empty values as unset", () => {
    expect(
      loadConfiguration({ HTTP_PORT: "", LOG_LEVEL: "", DATABASE_URL: databaseUrl }),
    ).toMatchObject({
      http: { port: 3000 },
      logLevel: "info",
    });
  });

  it("ignores variables it does not know", () => {
    expect(() =>
      loadConfiguration({ PATH: "/usr/bin", HOME: "/home/owner", RUN_STORE: "memory" }),
    ).not.toThrow();
  });

  it("reports every invalid variable at once", () => {
    const error = captureConfigurationError(() =>
      loadConfiguration({ HTTP_PORT: "99999", LOG_LEVEL: "loud", RUN_STORE: "memory" }),
    );

    expect(error.issues).toHaveLength(2);
    expect(error.issues[0]).toMatch(/^HTTP_PORT: /);
    expect(error.issues[1]).toMatch(/^LOG_LEVEL: /);
  });

  it("rejects a port that is not a number", () => {
    const error = captureConfigurationError(() =>
      loadConfiguration({ HTTP_PORT: "web", RUN_STORE: "memory" }),
    );

    expect(error.issues).toEqual([expect.stringMatching(/^HTTP_PORT: /)]);
  });

  it("never repeats the rejected value in the error", () => {
    const rejectedValue = "not-a-level-7f3a9c";

    const error = captureConfigurationError(() =>
      loadConfiguration({ LOG_LEVEL: rejectedValue, RUN_STORE: "memory" }),
    );

    expect(error.message).not.toContain(rejectedValue);
  });

  describe("run store", () => {
    it("needs no database in memory mode", () => {
      expect(loadConfiguration({ RUN_STORE: "memory" }).runStore).toEqual({ adapter: "memory" });
    });

    it("requires DATABASE_URL for postgres", () => {
      const error = captureConfigurationError(() => loadConfiguration({}));

      expect(error.issues).toEqual(["DATABASE_URL: is required when RUN_STORE is postgres"]);
    });

    it("rejects a URL that is not for postgres", () => {
      const error = captureConfigurationError(() =>
        loadConfiguration({ DATABASE_URL: "mysql://root@localhost/autopilot" }),
      );

      expect(error.issues).toEqual(["DATABASE_URL: must be a postgres:// URL"]);
    });

    it("never repeats the database URL, which holds the password", () => {
      const urlWithPassword = "postgres://autopilot:s3cret-pass@127.0.0.1:99999999/autopilot";

      const error = captureConfigurationError(() =>
        loadConfiguration({ DATABASE_URL: urlWithPassword }),
      );

      expect(error.message).not.toContain("s3cret-pass");
    });

    it("refuses a store it does not know", () => {
      const error = captureConfigurationError(() => loadConfiguration({ RUN_STORE: "redis" }));

      expect(error.issues[0]).toMatch(/^RUN_STORE: /);
    });
  });
});
