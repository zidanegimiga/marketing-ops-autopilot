import type { z } from "zod";
import {
  type Configuration,
  configurationSchema,
  type EmbeddingConfiguration,
  embeddingConfigurationSchema,
  type ModelConfiguration,
  modelConfigurationSchema,
} from "./configuration-schema.ts";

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
  return parseOrThrow(configurationSchema, environmentVariables);
}

export function loadModelConfiguration(
  environmentVariables: EnvironmentVariables,
): ModelConfiguration {
  return parseOrThrow(modelConfigurationSchema, environmentVariables);
}

export function loadEmbeddingConfiguration(
  environmentVariables: EnvironmentVariables,
): EmbeddingConfiguration {
  return parseOrThrow(embeddingConfigurationSchema, environmentVariables);
}

function parseOrThrow<Output>(
  schema: z.ZodType<Output>,
  environmentVariables: EnvironmentVariables,
): Output {
  const result = schema.safeParse(withoutEmptyValues(environmentVariables));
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
