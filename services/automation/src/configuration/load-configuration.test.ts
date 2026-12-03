import { describe, expect, it } from "vitest";
import { ConfigurationError, loadConfiguration } from "./load-configuration.ts";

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
  it("applies defaults when nothing is set", () => {
    expect(loadConfiguration({})).toEqual({
      environment: "development",
      http: { host: "127.0.0.1", port: 3000 },
      logLevel: "info",
    });
  });

  it("reads and converts values from the environment", () => {
    const configuration = loadConfiguration({
      NODE_ENV: "production",
      HTTP_HOST: "0.0.0.0",
      HTTP_PORT: "8080",
      LOG_LEVEL: "warn",
    });

    expect(configuration).toEqual({
      environment: "production",
      http: { host: "0.0.0.0", port: 8080 },
      logLevel: "warn",
    });
  });

  it("treats empty values as unset", () => {
    expect(loadConfiguration({ HTTP_PORT: "", LOG_LEVEL: "" })).toMatchObject({
      http: { port: 3000 },
      logLevel: "info",
    });
  });

  it("ignores variables it does not know", () => {
    expect(() => loadConfiguration({ PATH: "/usr/bin", HOME: "/home/owner" })).not.toThrow();
  });

  it("reports every invalid variable at once", () => {
    const error = captureConfigurationError(() =>
      loadConfiguration({ HTTP_PORT: "99999", LOG_LEVEL: "loud" }),
    );

    expect(error.issues).toHaveLength(2);
    expect(error.issues[0]).toMatch(/^HTTP_PORT: /);
    expect(error.issues[1]).toMatch(/^LOG_LEVEL: /);
  });

  it("rejects a port that is not a number", () => {
    const error = captureConfigurationError(() => loadConfiguration({ HTTP_PORT: "web" }));

    expect(error.issues).toEqual([expect.stringMatching(/^HTTP_PORT: /)]);
  });

  it("never repeats the rejected value in the error", () => {
    const rejectedValue = "not-a-level-7f3a9c";

    const error = captureConfigurationError(() => loadConfiguration({ LOG_LEVEL: rejectedValue }));

    expect(error.message).not.toContain(rejectedValue);
  });
});
