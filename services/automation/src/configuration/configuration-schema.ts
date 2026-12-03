import { z } from "zod";

const logLevels = ["fatal", "error", "warn", "info", "debug", "trace", "silent"] as const;

const postgresUrl = z.url({ protocol: /^postgres(ql)?$/, error: "must be a postgres:// URL" });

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
});

type EnvironmentVariables = z.output<typeof environmentVariablesSchema>;

export interface DatabaseConfiguration {
  readonly url: string;
  readonly poolSize: number;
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

export type Configuration = z.output<typeof configurationSchema>;
