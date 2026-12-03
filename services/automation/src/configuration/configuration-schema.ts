import { z } from "zod";

const logLevels = ["fatal", "error", "warn", "info", "debug", "trace", "silent"] as const;

export const configurationSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    HTTP_HOST: z.string().min(1).default("127.0.0.1"),
    HTTP_PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    LOG_LEVEL: z.enum(logLevels).default("info"),
  })
  .transform((variables) => ({
    environment: variables.NODE_ENV,
    http: {
      host: variables.HTTP_HOST,
      port: variables.HTTP_PORT,
    },
    logLevel: variables.LOG_LEVEL,
  }));

export type Configuration = z.output<typeof configurationSchema>;
