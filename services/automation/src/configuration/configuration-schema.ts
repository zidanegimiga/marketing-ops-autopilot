import { z } from "zod";
import { isValidTimeZone } from "../modules/console/domain/week.ts";
import {
  type AnthropicEffort,
  anthropicEfforts,
} from "../modules/models/adapters/anthropic/anthropic-efforts.ts";

const logLevels = ["fatal", "error", "warn", "info", "debug", "trace", "silent"] as const;

// Slack user ids by team member id, such as {"collins-odhiambo":"U0123ABCD"}.
const slackUserIds = z
  .string()
  .transform((text, context) => {
    try {
      return JSON.parse(text) as unknown;
    } catch {
      context.issues.push({ code: "custom", message: "must be JSON", input: undefined });
      return z.NEVER;
    }
  })
  .pipe(
    z.record(
      z.string().min(1),
      z.string().regex(/^[UW][A-Z0-9]+$/, { error: "must be a Slack user id, such as U0123ABCD" }),
      { error: "must map team member ids to Slack user ids" },
    ),
  );

const postgresUrl = z.url({ protocol: /^postgres(ql)?$/, error: "must be a postgres:// URL" });

const modelVariablesSchema = z.object({
  MODEL_PROVIDER: z.enum(["ollama", "gemini", "groq", "anthropic"]).default("ollama"),
  OLLAMA_BASE_URL: z.url({ protocol: /^https?$/ }).default("http://127.0.0.1:11434"),
  OLLAMA_MODEL: z.string().min(1).default("qwen2.5:7b"),
  GEMINI_API_KEY: z.string().min(1).optional(),
  GEMINI_MODEL: z.string().min(1).default("gemini-3.5-flash-lite"),
  GROQ_API_KEY: z.string().min(1).optional(),
  GROQ_MODEL: z.string().min(1).default("openai/gpt-oss-20b"),
  ANTHROPIC_API_KEY: z.string().min(1).optional(),
  ANTHROPIC_MODEL: z.string().min(1).default("claude-opus-5-5"),
  ANTHROPIC_EFFORT: z.enum(anthropicEfforts).default("low"),
  EMBEDDINGS: z.enum(["ollama", "gemini", "hashing"]).default("ollama"),
  OLLAMA_EMBEDDING_MODEL: z.string().min(1).default("nomic-embed-text"),
  GEMINI_EMBEDDING_MODEL: z.string().min(1).default("gemini-embedding-2"),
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
  CONSOLE_API_TOKEN: z
    .string({ error: "is required" })
    .min(32, { error: "must be at least 32 characters" }),
  TIME_ZONE: z
    .string()
    .refine(isValidTimeZone, { error: "must be a time zone name, such as Africa/Nairobi" })
    .default("Africa/Nairobi"),
  ...modelVariablesSchema.shape,
  LEAD_SCORING: z.enum(["weighted", "urgent-first"]).default("weighted"),
  LEAD_ROUTING: z.enum(["territory", "single-rep"]).default("territory"),
  CRM: z.enum(["memory", "hubspot"]).default("memory"),
  HUBSPOT_ACCESS_TOKEN: z.string().min(1).optional(),
  HUBSPOT_PORTAL_ID: z
    .string()
    .regex(/^\d+$/, { error: "must be the numeric HubSpot account id" })
    .optional(),
  HUBSPOT_PIPELINE: z.string().min(1).default("default"),
  HUBSPOT_DEAL_STAGE: z.string().min(1).default("appointmentscheduled"),
  TEAM_CHAT: z.enum(["log", "slack"]).default("log"),
  SLACK_BOT_TOKEN: z.string().min(1).optional(),
  SLACK_LEADS_CHANNEL: z.string().min(1).optional(),
  SLACK_MARKETING_CHANNEL: z.string().min(1).optional(),
  SLACK_SUPPORT_CHANNEL: z.string().min(1).optional(),
  SLACK_SIGNING_SECRET: z.string().min(1).optional(),
  SLACK_USER_IDS: slackUserIds.default({}),
  EMAIL_SENDER: z.enum(["log", "brevo"]).default("log"),
  BREVO_API_KEY: z.string().min(1).optional(),
  EMAIL_FROM_ADDRESS: z.email({ error: "must be an email address" }).optional(),
  POST_SCHEDULER: z.enum(["log", "buffer"]).default("log"),
  BUFFER_API_KEY: z.string().min(1).optional(),
  BUFFER_LINKEDIN_CHANNEL_ID: z.string().min(1).optional(),
  REPLY_ESCALATION_MINUTES: z.coerce.number().int().min(1).max(10_080).default(120),
  ESCALATION_CHECK_SECONDS: z.coerce.number().int().min(5).max(3600).default(60),
  INTEGRATION_TIMEOUT_SECONDS: z.coerce.number().int().min(1).max(120).default(15),
  MARKETING_DATA: z.enum(["exports"]).default("exports"),
  MARKETING_EXPORTS_DIRECTORY: z.string().min(1).default("fixtures/marketing-exports"),
  REPORT_SHEET: z.enum(["none", "google_sheets"]).default("none"),
  GOOGLE_SERVICE_ACCOUNT_KEY_FILE: z.string().min(1).optional(),
  GOOGLE_SHEETS_SPREADSHEET_ID: z
    .string()
    .regex(/^[A-Za-z0-9_-]+$/, "is the id from the spreadsheet's address, not the whole address")
    .optional(),
});

type EnvironmentVariables = z.output<typeof environmentVariablesSchema>;
type ModelVariables = z.output<typeof modelVariablesSchema>;

export interface DatabaseConfiguration {
  readonly url: string;
  readonly poolSize: number;
}

export type ModelConfiguration =
  | {
      readonly adapter: "ollama";
      readonly baseUrl: string;
      readonly model: string;
      readonly timeoutMilliseconds: number;
    }
  | {
      readonly adapter: "gemini" | "groq";
      readonly apiKey: string;
      readonly model: string;
      readonly timeoutMilliseconds: number;
    }
  | {
      readonly adapter: "anthropic";
      readonly apiKey: string;
      readonly model: string;
      readonly effort: AnthropicEffort;
      readonly timeoutMilliseconds: number;
    };

// How text is turned into vectors for the knowledge base. hashing needs no
// model and runs offline.
export type EmbeddingConfiguration =
  | {
      readonly adapter: "ollama";
      readonly baseUrl: string;
      readonly model: string;
      readonly timeoutMilliseconds: number;
    }
  | {
      readonly adapter: "gemini";
      readonly apiKey: string;
      readonly model: string;
      readonly timeoutMilliseconds: number;
    }
  | { readonly adapter: "hashing" };

export interface LeadConfiguration {
  readonly scoring: "weighted" | "urgent-first";
  readonly routing: "territory" | "single-rep";
}

export type CrmConfiguration =
  | { readonly adapter: "memory" }
  | {
      readonly adapter: "hubspot";
      readonly accessToken: string;
      readonly portalId: string | null;
      readonly pipeline: string;
      readonly dealStage: string;
      readonly timeoutMilliseconds: number;
    };

export type TeamChatConfiguration =
  | { readonly adapter: "log" }
  | {
      readonly adapter: "slack";
      readonly botToken: string;
      readonly channels: {
        readonly leads: string;
        readonly marketing: string;
        readonly support: string;
      };
      readonly signingSecret: string;
      readonly userIds: Readonly<Record<string, string>>;
      readonly timeoutMilliseconds: number;
    };

export type EmailConfiguration =
  | { readonly adapter: "log" }
  | {
      readonly adapter: "brevo";
      readonly apiKey: string;
      readonly fromAddress: string;
      readonly timeoutMilliseconds: number;
    };

// Where approved posts are scheduled. Buffer posts to the channels it has an
// id for; log writes every LinkedIn post to the service log.
export type PostSchedulerConfiguration =
  | { readonly adapter: "log" }
  | {
      readonly adapter: "buffer";
      readonly apiKey: string;
      readonly channelIds: { readonly linkedin: string };
      readonly timeoutMilliseconds: number;
    };

export interface ReplyConfiguration {
  readonly escalationMinutes: number;
  readonly escalationCheckMilliseconds: number;
}

// Where the weekly report reads each platform's figures. Exports are the only
// source so far; live APIs would be further adapters.
export type MarketingDataConfiguration = {
  readonly adapter: "exports";
  // Relative to the repository root unless absolute.
  readonly directory: string;
};

// Where the report rows are copied for the dashboard.
export type ReportSheetConfiguration =
  | { readonly adapter: "none" }
  | {
      readonly adapter: "google_sheets";
      // A service account key file from Google Cloud, kept outside the repository.
      readonly keyFile: string;
      readonly spreadsheetId: string;
      readonly timeoutMilliseconds: number;
    };

export interface ReportingConfiguration {
  readonly timeZone: string;
  readonly marketingData: MarketingDataConfiguration;
  readonly sheet: ReportSheetConfiguration;
}

export type RunStoreConfiguration =
  | { readonly adapter: "memory" }
  | { readonly adapter: "postgres"; readonly database: DatabaseConfiguration };

export const configurationSchema = environmentVariablesSchema.transform((variables, context) => {
  const runStore = toRunStoreConfiguration(variables);
  if (runStore === undefined) {
    context.issues.push(missing("DATABASE_URL", "is required when RUN_STORE is postgres"));
  }
  const builtModel = toModelConfiguration(variables);
  const model = "configuration" in builtModel ? builtModel.configuration : undefined;
  if ("missing" in builtModel) {
    context.issues.push(missingModelSetting(builtModel.missing, variables.MODEL_PROVIDER));
  }
  const embeddings = toEmbeddingConfiguration(variables);
  if (embeddings === undefined) {
    context.issues.push(missing("GEMINI_API_KEY", "is required when EMBEDDINGS is gemini"));
  }
  const crm = toCrmConfiguration(variables);
  if (crm === undefined) {
    context.issues.push(missing("HUBSPOT_ACCESS_TOKEN", "is required when CRM is hubspot"));
  }
  const teamChat = toTeamChatConfiguration(variables);
  for (const variable of [
    "SLACK_BOT_TOKEN",
    "SLACK_LEADS_CHANNEL",
    "SLACK_SIGNING_SECRET",
  ] as const) {
    if (variables.TEAM_CHAT === "slack" && variables[variable] === undefined) {
      context.issues.push(missing(variable, "is required when TEAM_CHAT is slack"));
    }
  }
  const reportSheet = toReportSheetConfiguration(variables);
  for (const variable of [
    "GOOGLE_SERVICE_ACCOUNT_KEY_FILE",
    "GOOGLE_SHEETS_SPREADSHEET_ID",
  ] as const) {
    if (variables.REPORT_SHEET === "google_sheets" && variables[variable] === undefined) {
      context.issues.push(missing(variable, "is required when REPORT_SHEET is google_sheets"));
    }
  }
  const email = toEmailConfiguration(variables);
  for (const variable of ["BREVO_API_KEY", "EMAIL_FROM_ADDRESS"] as const) {
    if (variables.EMAIL_SENDER === "brevo" && variables[variable] === undefined) {
      context.issues.push(missing(variable, "is required when EMAIL_SENDER is brevo"));
    }
  }
  const postScheduler = toPostSchedulerConfiguration(variables);
  for (const variable of ["BUFFER_API_KEY", "BUFFER_LINKEDIN_CHANNEL_ID"] as const) {
    if (variables.POST_SCHEDULER === "buffer" && variables[variable] === undefined) {
      context.issues.push(missing(variable, "is required when POST_SCHEDULER is buffer"));
    }
  }
  if (
    runStore === undefined ||
    postScheduler === undefined ||
    model === undefined ||
    embeddings === undefined ||
    crm === undefined ||
    teamChat === undefined ||
    email === undefined ||
    reportSheet === undefined
  ) {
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
    console: {
      token: variables.CONSOLE_API_TOKEN,
      timeZone: variables.TIME_ZONE,
    },
    model,
    embeddings,
    leads: { scoring: variables.LEAD_SCORING, routing: variables.LEAD_ROUTING },
    crm,
    teamChat,
    email,
    postScheduler,
    replies: {
      escalationMinutes: variables.REPLY_ESCALATION_MINUTES,
      escalationCheckMilliseconds: variables.ESCALATION_CHECK_SECONDS * 1000,
    } satisfies ReplyConfiguration,
    reporting: {
      timeZone: variables.TIME_ZONE,
      marketingData: {
        adapter: variables.MARKETING_DATA,
        directory: variables.MARKETING_EXPORTS_DIRECTORY,
      },
      sheet: reportSheet,
    } satisfies ReportingConfiguration,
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

function toCrmConfiguration(variables: EnvironmentVariables): CrmConfiguration | undefined {
  if (variables.CRM === "memory") {
    return { adapter: "memory" };
  }
  if (variables.HUBSPOT_ACCESS_TOKEN === undefined) {
    return undefined;
  }
  return {
    adapter: "hubspot",
    accessToken: variables.HUBSPOT_ACCESS_TOKEN,
    portalId: variables.HUBSPOT_PORTAL_ID ?? null,
    pipeline: variables.HUBSPOT_PIPELINE,
    dealStage: variables.HUBSPOT_DEAL_STAGE,
    timeoutMilliseconds: variables.INTEGRATION_TIMEOUT_SECONDS * 1000,
  };
}

function toReportSheetConfiguration(
  variables: EnvironmentVariables,
): ReportSheetConfiguration | undefined {
  if (variables.REPORT_SHEET === "none") {
    return { adapter: "none" };
  }
  if (
    variables.GOOGLE_SERVICE_ACCOUNT_KEY_FILE === undefined ||
    variables.GOOGLE_SHEETS_SPREADSHEET_ID === undefined
  ) {
    return undefined;
  }
  return {
    adapter: "google_sheets",
    keyFile: variables.GOOGLE_SERVICE_ACCOUNT_KEY_FILE,
    spreadsheetId: variables.GOOGLE_SHEETS_SPREADSHEET_ID,
    timeoutMilliseconds: variables.INTEGRATION_TIMEOUT_SECONDS * 1000,
  };
}

function toTeamChatConfiguration(
  variables: EnvironmentVariables,
): TeamChatConfiguration | undefined {
  if (variables.TEAM_CHAT === "log") {
    return { adapter: "log" };
  }
  if (
    variables.SLACK_BOT_TOKEN === undefined ||
    variables.SLACK_LEADS_CHANNEL === undefined ||
    variables.SLACK_SIGNING_SECRET === undefined
  ) {
    return undefined;
  }
  return {
    adapter: "slack",
    botToken: variables.SLACK_BOT_TOKEN,
    // Marketing and support messages go to the leads channel until each has
    // its own.
    channels: {
      leads: variables.SLACK_LEADS_CHANNEL,
      marketing: variables.SLACK_MARKETING_CHANNEL ?? variables.SLACK_LEADS_CHANNEL,
      support: variables.SLACK_SUPPORT_CHANNEL ?? variables.SLACK_LEADS_CHANNEL,
    },
    signingSecret: variables.SLACK_SIGNING_SECRET,
    userIds: variables.SLACK_USER_IDS,
    timeoutMilliseconds: variables.INTEGRATION_TIMEOUT_SECONDS * 1000,
  };
}

function toEmailConfiguration(variables: EnvironmentVariables): EmailConfiguration | undefined {
  if (variables.EMAIL_SENDER === "log") {
    return { adapter: "log" };
  }
  if (variables.BREVO_API_KEY === undefined || variables.EMAIL_FROM_ADDRESS === undefined) {
    return undefined;
  }
  return {
    adapter: "brevo",
    apiKey: variables.BREVO_API_KEY,
    fromAddress: variables.EMAIL_FROM_ADDRESS,
    timeoutMilliseconds: variables.INTEGRATION_TIMEOUT_SECONDS * 1000,
  };
}

function toPostSchedulerConfiguration(
  variables: EnvironmentVariables,
): PostSchedulerConfiguration | undefined {
  if (variables.POST_SCHEDULER === "log") {
    return { adapter: "log" };
  }
  if (
    variables.BUFFER_API_KEY === undefined ||
    variables.BUFFER_LINKEDIN_CHANNEL_ID === undefined
  ) {
    return undefined;
  }
  return {
    adapter: "buffer",
    apiKey: variables.BUFFER_API_KEY,
    channelIds: { linkedin: variables.BUFFER_LINKEDIN_CHANNEL_ID },
    timeoutMilliseconds: variables.INTEGRATION_TIMEOUT_SECONDS * 1000,
  };
}

// A provider's settings, or the variable it needs and does not have.
type BuiltModelConfiguration =
  | { readonly configuration: ModelConfiguration }
  | { readonly missing: string };

type ModelProviderName = ModelVariables["MODEL_PROVIDER"];

// One entry per MODEL_PROVIDER value.
const modelConfigurationBuilders: {
  readonly [Provider in ModelProviderName]: (
    variables: ModelVariables,
    timeoutMilliseconds: number,
  ) => BuiltModelConfiguration;
} = {
  ollama: (variables, timeoutMilliseconds) => ({
    configuration: {
      adapter: "ollama",
      baseUrl: variables.OLLAMA_BASE_URL,
      model: variables.OLLAMA_MODEL,
      timeoutMilliseconds,
    },
  }),
  gemini: (variables, timeoutMilliseconds) =>
    variables.GEMINI_API_KEY === undefined
      ? { missing: "GEMINI_API_KEY" }
      : {
          configuration: {
            adapter: "gemini",
            apiKey: variables.GEMINI_API_KEY,
            model: variables.GEMINI_MODEL,
            timeoutMilliseconds,
          },
        },
  anthropic: (variables, timeoutMilliseconds) =>
    variables.ANTHROPIC_API_KEY === undefined
      ? { missing: "ANTHROPIC_API_KEY" }
      : {
          configuration: {
            adapter: "anthropic",
            apiKey: variables.ANTHROPIC_API_KEY,
            model: variables.ANTHROPIC_MODEL,
            effort: variables.ANTHROPIC_EFFORT,
            timeoutMilliseconds,
          },
        },
  groq: (variables, timeoutMilliseconds) =>
    variables.GROQ_API_KEY === undefined
      ? { missing: "GROQ_API_KEY" }
      : {
          configuration: {
            adapter: "groq",
            apiKey: variables.GROQ_API_KEY,
            model: variables.GROQ_MODEL,
            timeoutMilliseconds,
          },
        },
};

function toModelConfiguration(variables: ModelVariables): BuiltModelConfiguration {
  return modelConfigurationBuilders[variables.MODEL_PROVIDER](
    variables,
    variables.MODEL_TIMEOUT_SECONDS * 1000,
  );
}

function missingModelSetting(variable: string, provider: ModelProviderName) {
  return missing(variable, `is required when MODEL_PROVIDER is ${provider}`);
}

function toEmbeddingConfiguration(variables: ModelVariables): EmbeddingConfiguration | undefined {
  const timeoutMilliseconds = variables.MODEL_TIMEOUT_SECONDS * 1000;
  if (variables.EMBEDDINGS === "hashing") {
    return { adapter: "hashing" };
  }
  if (variables.EMBEDDINGS === "ollama") {
    return {
      adapter: "ollama",
      baseUrl: variables.OLLAMA_BASE_URL,
      model: variables.OLLAMA_EMBEDDING_MODEL,
      timeoutMilliseconds,
    };
  }
  if (variables.GEMINI_API_KEY === undefined) {
    return undefined;
  }
  return {
    adapter: "gemini",
    apiKey: variables.GEMINI_API_KEY,
    model: variables.GEMINI_EMBEDDING_MODEL,
    timeoutMilliseconds,
  };
}

function missing(variable: string, message: string): z.core.$ZodRawIssue {
  return { code: "custom", path: [variable], message, input: undefined };
}

export type Configuration = z.output<typeof configurationSchema>;

// Tools that only call the model, such as the evaluation command, read just
// these settings so they run without a database or webhook secret.
export const modelConfigurationSchema = modelVariablesSchema.transform((variables, context) => {
  const model = toModelConfiguration(variables);
  if ("missing" in model) {
    context.issues.push(missingModelSetting(model.missing, variables.MODEL_PROVIDER));
    return z.NEVER;
  }
  return model.configuration;
});

// Tools that only embed text, such as the index command and the retrieval
// evaluation, read just these settings.
export const embeddingConfigurationSchema = modelVariablesSchema.transform((variables, context) => {
  const embeddings = toEmbeddingConfiguration(variables);
  if (embeddings === undefined) {
    context.issues.push(missing("GEMINI_API_KEY", "is required when EMBEDDINGS is gemini"));
    return z.NEVER;
  }
  return embeddings;
});
