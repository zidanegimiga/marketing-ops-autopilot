import type { z } from "zod";
import { type Configuration, configurationSchema } from "./configuration-schema.ts";

export type EnvironmentVariables = Readonly<Record<string, string | undefined>>;

export class ConfigurationError extends Error {
  readonly issues: readonly string[];

  constructor(issues: readonly string[]) {
    super(`Invalid configuration:\n${issues.map((issue) => `  - ${issue}`).join("\n")}`);
    this.name = "ConfigurationError";
    this.issues = issues;
  }
}

export function loadConfiguration(environmentVariables: EnvironmentVariables): Configuration {
  const result = configurationSchema.safeParse(withoutEmptyValues(environmentVariables));
  if (!result.success) {
    throw new ConfigurationError(result.error.issues.map(describeIssue));
  }
  return result.data;
}

function withoutEmptyValues(environmentVariables: EnvironmentVariables): EnvironmentVariables {
  return Object.fromEntries(
    Object.entries(environmentVariables).filter(([, value]) => value !== undefined && value !== ""),
  );
}

// Names the variable and the rule it broke, never the value, so secrets stay out of logs.
function describeIssue(issue: z.core.$ZodIssue): string {
  return `${issue.path.join(".")}: ${issue.message}`;
}
