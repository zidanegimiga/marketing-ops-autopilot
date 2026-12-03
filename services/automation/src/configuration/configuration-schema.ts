import { z } from "zod";

const logLevels = ["fatal", "error", "warn", "info", "debug", "trace", "silent"] as const;

const postgresUrl = z.url({ protocol: /^postgres(ql)?$/, error: "must be a postgres:// URL" });

const modelVariablesSchema = z.object({
  MODEL_PROVIDER: z.enum(["ollama"]).default("ollama"),
  OLLAMA_BASE_URL: z.url({ protocol: /^https?$/ }).default("http://127.0.0.1:11434"),
  OLLAMA_MODEL: z.string().min(1).default("qwen2.5:7b"),
  // The first call after Ollama starts also loads the model, which can take a while.
  MODEL_TIMEOUT_SECONDS: z.coerce.number().int().min(1).max(600).default(120),
});

const environmentVariablesSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  HTTP_HOST: z.string().min(1).default("127.0.0.1"),
  HTTP_PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  LOG_LEVEL: z.enum(logLevels).default("info"),
  RUN_STORE: z.enum(["postgres", "memory"]).default("postgres"),
  DATABASE_URL: postgresUrl.optional(),
  DATABASE_POOL_SIZE: z.coerce.number().int().min(1).max(50).default(10),
  WEBHOOK_SIGNING_SECRET: z
    .string({ error: "is required" })
    .min(32, { error: "must be at least 32 characters" }),
  ...modelVariablesSchema.shape,
  LEAD_SCORING: z.enum(["weighted", "urgent-first"]).default("weighted"),
  LEAD_ROUTING: z.enum(["territory", "single-rep"]).default("territory"),
});

type EnvironmentVariables = z.output<typeof environmentVariablesSchema>;

export interface DatabaseConfiguration {
  readonly url: string;
  readonly poolSize: number;
}

export interface ModelConfiguration {
  readonly adapter: "ollama";
  readonly baseUrl: string;
  readonly model: string;
  readonly timeoutMilliseconds: number;
}

export interface LeadConfiguration {
  readonly scoring: "weighted" | "urgent-first";
  readonly routing: "territory" | "single-rep";
}

export type RunStoreConfiguration =
  | { readonly adapter: "memory" }
  | { readonly adapter: "postgres"; readonly database: DatabaseConfiguration };

export const configurationSchema = environmentVariablesSchema.transform((variables, context) => {
  const runStore = toRunStoreConfiguration(variables);
  if (runStore === undefined) {
    context.issues.push({
      code: "custom",
      path: ["DATABASE_URL"],
      message: "is required when RUN_STORE is postgres",
      input: undefined,
    });
    return z.NEVER;
  }
  return {
    environment: variables.NODE_ENV,
    http: {
      host: variables.HTTP_HOST,
      port: variables.HTTP_PORT,
    },
    logLevel: variables.LOG_LEVEL,
    runStore,
    webhooks: {
      signingSecret: variables.WEBHOOK_SIGNING_SECRET,
    },
    model: toModelConfiguration(variables),
    leads: { scoring: variables.LEAD_SCORING, routing: variables.LEAD_ROUTING },
  };
});

function toRunStoreConfiguration(
  variables: EnvironmentVariables,
): RunStoreConfiguration | undefined {
  if (variables.RUN_STORE === "memory") {
    return { adapter: "memory" };
  }
  if (variables.DATABASE_URL === undefined) {
    return undefined;
  }
  return {
    adapter: "postgres",
    database: { url: variables.DATABASE_URL, poolSize: variables.DATABASE_POOL_SIZE },
  };
}

function toModelConfiguration(
  variables: z.output<typeof modelVariablesSchema>,
): ModelConfiguration {
  return {
    adapter: variables.MODEL_PROVIDER,
    baseUrl: variables.OLLAMA_BASE_URL,
    model: variables.OLLAMA_MODEL,
    timeoutMilliseconds: variables.MODEL_TIMEOUT_SECONDS * 1000,
  };
}

export type Configuration = z.output<typeof configurationSchema>;

// Tools that only call the model, such as the evaluation command, read just
// these settings so they run without a database or webhook secret.
export const modelConfigurationSchema = modelVariablesSchema.transform(toModelConfiguration);
