import { describe, expect, it } from "vitest";
import { ConfigurationError, loadConfiguration } from "./load-configuration.ts";

const databaseUrl = "postgres://autopilot:local-only@127.0.0.1:5432/autopilot";
const signingSecret = "test-signing-secret-0123456789abcdef";
const required = { WEBHOOK_SIGNING_SECRET: signingSecret };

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
  it("applies defaults when only the required values are set", () => {
    expect(loadConfiguration({ ...required, DATABASE_URL: databaseUrl })).toEqual({
      environment: "development",
      http: { host: "127.0.0.1", port: 3000 },
      logLevel: "info",
      runStore: { adapter: "postgres", database: { url: databaseUrl, poolSize: 10 } },
      webhooks: { signingSecret },
    });
  });

  it("reads and converts values from the environment", () => {
    const configuration = loadConfiguration({
      ...required,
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
      webhooks: { signingSecret },
    });
  });

  it("treats empty values as unset", () => {
    expect(
      loadConfiguration({ ...required, HTTP_PORT: "", LOG_LEVEL: "", DATABASE_URL: databaseUrl }),
    ).toMatchObject({
      http: { port: 3000 },
      logLevel: "info",
    });
  });

  it("ignores variables it does not know", () => {
    expect(() =>
      loadConfiguration({
        ...required,
        PATH: "/usr/bin",
        HOME: "/home/owner",
        RUN_STORE: "memory",
      }),
    ).not.toThrow();
  });

  it("reports every invalid variable at once", () => {
    const error = captureConfigurationError(() =>
      loadConfiguration({ HTTP_PORT: "99999", LOG_LEVEL: "loud", RUN_STORE: "memory" }),
    );

    expect(error.issues).toEqual([
      expect.stringMatching(/^HTTP_PORT: /),
      expect.stringMatching(/^LOG_LEVEL: /),
      "WEBHOOK_SIGNING_SECRET: is required",
    ]);
  });

  it("rejects a port that is not a number", () => {
    const error = captureConfigurationError(() =>
      loadConfiguration({ ...required, HTTP_PORT: "web", RUN_STORE: "memory" }),
    );

    expect(error.issues).toEqual([expect.stringMatching(/^HTTP_PORT: /)]);
  });

  it("never repeats the rejected value in the error", () => {
    const rejectedValue = "not-a-level-7f3a9c";

    const error = captureConfigurationError(() =>
      loadConfiguration({ ...required, LOG_LEVEL: rejectedValue, RUN_STORE: "memory" }),
    );

    expect(error.message).not.toContain(rejectedValue);
  });

  describe("run store", () => {
    it("needs no database in memory mode", () => {
      expect(loadConfiguration({ ...required, RUN_STORE: "memory" }).runStore).toEqual({
        adapter: "memory",
      });
    });

    it("requires DATABASE_URL for postgres", () => {
      const error = captureConfigurationError(() => loadConfiguration(required));

      expect(error.issues).toEqual(["DATABASE_URL: is required when RUN_STORE is postgres"]);
    });

    it("rejects a URL that is not for postgres", () => {
      const error = captureConfigurationError(() =>
        loadConfiguration({ ...required, DATABASE_URL: "mysql://root@localhost/autopilot" }),
      );

      expect(error.issues).toEqual(["DATABASE_URL: must be a postgres:// URL"]);
    });

    it("never repeats the database URL, which holds the password", () => {
      const urlWithPassword = "postgres://autopilot:s3cret-pass@127.0.0.1:99999999/autopilot";

      const error = captureConfigurationError(() =>
        loadConfiguration({ ...required, DATABASE_URL: urlWithPassword }),
      );

      expect(error.message).not.toContain("s3cret-pass");
    });

    it("refuses a store it does not know", () => {
      const error = captureConfigurationError(() =>
        loadConfiguration({ ...required, RUN_STORE: "redis" }),
      );

      expect(error.issues[0]).toMatch(/^RUN_STORE: /);
    });
  });

  describe("webhook signing secret", () => {
    it("is required", () => {
      const error = captureConfigurationError(() => loadConfiguration({ RUN_STORE: "memory" }));

      expect(error.issues).toEqual(["WEBHOOK_SIGNING_SECRET: is required"]);
    });

    it("must be long enough to resist guessing, and is never repeated", () => {
      const shortSecret = "too-short-secret";

      const error = captureConfigurationError(() =>
        loadConfiguration({ RUN_STORE: "memory", WEBHOOK_SIGNING_SECRET: shortSecret }),
      );

      expect(error.issues).toEqual(["WEBHOOK_SIGNING_SECRET: must be at least 32 characters"]);
      expect(error.message).not.toContain(shortSecret);
    });
  });
});
