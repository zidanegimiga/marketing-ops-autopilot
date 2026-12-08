import { describe, expect, it } from "vitest";
import {
  ConfigurationError,
  loadConfiguration,
  loadEmbeddingConfiguration,
  loadModelConfiguration,
} from "./load-configuration.ts";

const databaseUrl = "postgres://autopilot:local-only@127.0.0.1:5432/autopilot";
const signingSecret = "test-signing-secret-0123456789abcdef";
const consoleToken = "test-console-token-0123456789abcdef";
const required = { WEBHOOK_SIGNING_SECRET: signingSecret, CONSOLE_API_TOKEN: consoleToken };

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
      console: { token: consoleToken, timeZone: "Africa/Nairobi" },
      model: {
        adapter: "ollama",
        baseUrl: "http://127.0.0.1:11434",
        model: "qwen2.5:7b",
        timeoutMilliseconds: 120_000,
      },
      embeddings: {
        adapter: "ollama",
        baseUrl: "http://127.0.0.1:11434",
        model: "nomic-embed-text",
        timeoutMilliseconds: 120_000,
      },
      leads: { scoring: "weighted", routing: "territory" },
      crm: { adapter: "memory" },
      teamChat: { adapter: "log" },
      email: { adapter: "log" },
      postScheduler: { adapter: "log" },
      replies: { escalationMinutes: 120, escalationCheckMilliseconds: 60_000 },
      reporting: {
        timeZone: "Africa/Nairobi",
        marketingData: { adapter: "exports", directory: "fixtures/marketing-exports" },
        sheet: { adapter: "none" },
      },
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
      console: { token: consoleToken, timeZone: "Africa/Nairobi" },
      model: {
        adapter: "ollama",
        baseUrl: "http://127.0.0.1:11434",
        model: "qwen2.5:7b",
        timeoutMilliseconds: 120_000,
      },
      embeddings: {
        adapter: "ollama",
        baseUrl: "http://127.0.0.1:11434",
        model: "nomic-embed-text",
        timeoutMilliseconds: 120_000,
      },
      leads: { scoring: "weighted", routing: "territory" },
      crm: { adapter: "memory" },
      teamChat: { adapter: "log" },
      email: { adapter: "log" },
      postScheduler: { adapter: "log" },
      replies: { escalationMinutes: 120, escalationCheckMilliseconds: 60_000 },
      reporting: {
        timeZone: "Africa/Nairobi",
        marketingData: { adapter: "exports", directory: "fixtures/marketing-exports" },
        sheet: { adapter: "none" },
      },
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
      "CONSOLE_API_TOKEN: is required",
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

  describe("console", () => {
    it("requires a token long enough to resist guessing, and never repeats it", () => {
      const shortToken = "short-console-token";

      const error = captureConfigurationError(() =>
        loadConfiguration({
          RUN_STORE: "memory",
          WEBHOOK_SIGNING_SECRET: signingSecret,
          CONSOLE_API_TOKEN: shortToken,
        }),
      );

      expect(error.issues).toEqual(["CONSOLE_API_TOKEN: must be at least 32 characters"]);
      expect(error.message).not.toContain(shortToken);
    });

    it("reads the time zone and refuses one that does not exist", () => {
      expect(
        loadConfiguration({ ...required, RUN_STORE: "memory", TIME_ZONE: "Europe/London" }).console,
      ).toEqual({ token: consoleToken, timeZone: "Europe/London" });

      const error = captureConfigurationError(() =>
        loadConfiguration({ ...required, RUN_STORE: "memory", TIME_ZONE: "Nairobi" }),
      );

      expect(error.issues).toEqual(["TIME_ZONE: must be a time zone name, such as Africa/Nairobi"]);
    });
  });

  describe("webhook signing secret", () => {
    it("is required", () => {
      const error = captureConfigurationError(() =>
        loadConfiguration({ RUN_STORE: "memory", CONSOLE_API_TOKEN: consoleToken }),
      );

      expect(error.issues).toEqual(["WEBHOOK_SIGNING_SECRET: is required"]);
    });

    it("must be long enough to resist guessing, and is never repeated", () => {
      const shortSecret = "too-short-secret";

      const error = captureConfigurationError(() =>
        loadConfiguration({
          RUN_STORE: "memory",
          CONSOLE_API_TOKEN: consoleToken,
          WEBHOOK_SIGNING_SECRET: shortSecret,
        }),
      );

      expect(error.issues).toEqual(["WEBHOOK_SIGNING_SECRET: must be at least 32 characters"]);
      expect(error.message).not.toContain(shortSecret);
    });
  });

  describe("model", () => {
    it("reads the Ollama settings", () => {
      const { model } = loadConfiguration({
        ...required,
        RUN_STORE: "memory",
        OLLAMA_BASE_URL: "http://192.168.1.20:11434",
        OLLAMA_MODEL: "llama3.2:3b",
        MODEL_TIMEOUT_SECONDS: "30",
      });

      expect(model).toEqual({
        adapter: "ollama",
        baseUrl: "http://192.168.1.20:11434",
        model: "llama3.2:3b",
        timeoutMilliseconds: 30_000,
      });
    });

    it("reads the Gemini settings", () => {
      const { model } = loadConfiguration({
        ...required,
        RUN_STORE: "memory",
        MODEL_PROVIDER: "gemini",
        GEMINI_API_KEY: "test-gemini-key",
      });

      expect(model).toEqual({
        adapter: "gemini",
        apiKey: "test-gemini-key",
        model: "gemini-3.5-flash-lite",
        timeoutMilliseconds: 120_000,
      });
    });

    it("requires a Gemini key when Gemini is chosen", () => {
      const error = captureConfigurationError(() =>
        loadConfiguration({ ...required, RUN_STORE: "memory", MODEL_PROVIDER: "gemini" }),
      );

      expect(error.issues).toEqual(["GEMINI_API_KEY: is required when MODEL_PROVIDER is gemini"]);
    });

    it("reports a missing database and a missing Gemini key together", () => {
      const error = captureConfigurationError(() =>
        loadConfiguration({ ...required, MODEL_PROVIDER: "gemini" }),
      );

      expect(error.issues).toEqual([
        "DATABASE_URL: is required when RUN_STORE is postgres",
        "GEMINI_API_KEY: is required when MODEL_PROVIDER is gemini",
      ]);
    });

    it("reads the Groq settings", () => {
      const { model } = loadConfiguration({
        ...required,
        RUN_STORE: "memory",
        MODEL_PROVIDER: "groq",
        GROQ_API_KEY: "test-groq-key",
        GROQ_MODEL: "openai/gpt-oss-120b",
      });

      expect(model).toEqual({
        adapter: "groq",
        apiKey: "test-groq-key",
        model: "openai/gpt-oss-120b",
        timeoutMilliseconds: 120_000,
      });
    });

    it("requires a Groq key when Groq is chosen, and not a Gemini one", () => {
      const error = captureConfigurationError(() =>
        loadConfiguration({ ...required, RUN_STORE: "memory", MODEL_PROVIDER: "groq" }),
      );

      expect(error.issues).toEqual(["GROQ_API_KEY: is required when MODEL_PROVIDER is groq"]);
    });

    it("reads the Anthropic settings, with low effort unless set", () => {
      const settings = {
        ...required,
        RUN_STORE: "memory",
        MODEL_PROVIDER: "anthropic",
        ANTHROPIC_API_KEY: "test-anthropic-key",
      };

      expect(loadConfiguration(settings).model).toEqual({
        adapter: "anthropic",
        apiKey: "test-anthropic-key",
        model: "claude-opus-5-5",
        effort: "low",
        timeoutMilliseconds: 120_000,
      });
      expect(loadConfiguration({ ...settings, ANTHROPIC_EFFORT: "high" }).model).toMatchObject({
        effort: "high",
      });
    });

    it("requires an Anthropic key when Anthropic is chosen, and refuses an unknown effort", () => {
      const missingKey = captureConfigurationError(() =>
        loadConfiguration({ ...required, RUN_STORE: "memory", MODEL_PROVIDER: "anthropic" }),
      );
      const wrongEffort = captureConfigurationError(() =>
        loadConfiguration({
          ...required,
          RUN_STORE: "memory",
          MODEL_PROVIDER: "anthropic",
          ANTHROPIC_API_KEY: "test-anthropic-key",
          ANTHROPIC_EFFORT: "extreme",
        }),
      );

      expect(missingKey.issues).toEqual([
        "ANTHROPIC_API_KEY: is required when MODEL_PROVIDER is anthropic",
      ]);
      expect(wrongEffort.issues).toEqual([expect.stringMatching(/^ANTHROPIC_EFFORT: /)]);
    });

    it("refuses a provider it has no adapter for", () => {
      const error = captureConfigurationError(() =>
        loadConfiguration({ ...required, RUN_STORE: "memory", MODEL_PROVIDER: "openai" }),
      );

      expect(error.issues).toEqual([expect.stringMatching(/^MODEL_PROVIDER: /)]);
    });

    it("refuses a base URL that is not http", () => {
      const error = captureConfigurationError(() =>
        loadConfiguration({ ...required, RUN_STORE: "memory", OLLAMA_BASE_URL: "ftp://models" }),
      );

      expect(error.issues).toEqual([expect.stringMatching(/^OLLAMA_BASE_URL: /)]);
    });
  });
});

describe("lead strategies", () => {
  it("reads the scoring and routing strategies", () => {
    const { leads } = loadConfiguration({
      ...required,
      RUN_STORE: "memory",
      LEAD_SCORING: "urgent-first",
      LEAD_ROUTING: "single-rep",
    });

    expect(leads).toEqual({ scoring: "urgent-first", routing: "single-rep" });
  });

  it("refuses a strategy it does not know", () => {
    const error = captureConfigurationError(() =>
      loadConfiguration({ ...required, RUN_STORE: "memory", LEAD_ROUTING: "random" }),
    );

    expect(error.issues).toEqual([expect.stringMatching(/^LEAD_ROUTING: /)]);
  });
});

describe("integrations", () => {
  it("reads the HubSpot settings", () => {
    const { crm } = loadConfiguration({
      ...required,
      RUN_STORE: "memory",
      CRM: "hubspot",
      HUBSPOT_ACCESS_TOKEN: "test-hubspot-token",
      HUBSPOT_PORTAL_ID: "1234567",
      INTEGRATION_TIMEOUT_SECONDS: "20",
    });

    expect(crm).toEqual({
      adapter: "hubspot",
      accessToken: "test-hubspot-token",
      portalId: "1234567",
      pipeline: "default",
      dealStage: "appointmentscheduled",
      timeoutMilliseconds: 20_000,
    });
  });

  it("requires a HubSpot token when HubSpot is chosen", () => {
    const error = captureConfigurationError(() =>
      loadConfiguration({ ...required, RUN_STORE: "memory", CRM: "hubspot" }),
    );

    expect(error.issues).toEqual(["HUBSPOT_ACCESS_TOKEN: is required when CRM is hubspot"]);
  });

  it("refuses a portal id that is not a number", () => {
    const error = captureConfigurationError(() =>
      loadConfiguration({ ...required, RUN_STORE: "memory", HUBSPOT_PORTAL_ID: "app.hubspot.com" }),
    );

    expect(error.issues).toEqual([expect.stringMatching(/^HUBSPOT_PORTAL_ID: /)]);
  });

  it("reads the Slack settings", () => {
    const { teamChat } = loadConfiguration({
      ...required,
      RUN_STORE: "memory",
      TEAM_CHAT: "slack",
      SLACK_BOT_TOKEN: "xoxb-test-token",
      SLACK_LEADS_CHANNEL: "C0LEADS",
      SLACK_SIGNING_SECRET: "test-slack-signing-secret",
      SLACK_USER_IDS: '{"collins-odhiambo":"U0COLLINS"}',
    });

    expect(teamChat).toEqual({
      adapter: "slack",
      botToken: "xoxb-test-token",
      channels: { leads: "C0LEADS", marketing: "C0LEADS", support: "C0LEADS" },
      signingSecret: "test-slack-signing-secret",
      userIds: { "collins-odhiambo": "U0COLLINS" },
      timeoutMilliseconds: 15_000,
    });
  });

  it("reads the weekly report's exports from another folder", () => {
    const { reporting } = loadConfiguration({
      ...required,
      RUN_STORE: "memory",
      TIME_ZONE: "Europe/London",
      MARKETING_EXPORTS_DIRECTORY: "/srv/exports",
    });

    expect(reporting).toEqual({
      timeZone: "Europe/London",
      marketingData: { adapter: "exports", directory: "/srv/exports" },
      sheet: { adapter: "none" },
    });
  });

  it("copies the report rows to a Google Sheet when one is set", () => {
    const { reporting } = loadConfiguration({
      ...required,
      RUN_STORE: "memory",
      REPORT_SHEET: "google_sheets",
      GOOGLE_SERVICE_ACCOUNT_KEY_FILE: "/home/owner/keys/halden-report.json",
      GOOGLE_SHEETS_SPREADSHEET_ID: "1aBcD_eFgH-ijkLMNOP",
    });

    expect(reporting.sheet).toEqual({
      adapter: "google_sheets",
      keyFile: "/home/owner/keys/halden-report.json",
      spreadsheetId: "1aBcD_eFgH-ijkLMNOP",
      timeoutMilliseconds: 15_000,
    });
  });

  it("asks for the key file and the spreadsheet id when the Google Sheet is chosen", () => {
    expect(() =>
      loadConfiguration({ ...required, RUN_STORE: "memory", REPORT_SHEET: "google_sheets" }),
    ).toThrow(/GOOGLE_SERVICE_ACCOUNT_KEY_FILE[\s\S]*GOOGLE_SHEETS_SPREADSHEET_ID/);
  });

  it("refuses a whole spreadsheet address where the id belongs", () => {
    expect(() =>
      loadConfiguration({
        ...required,
        RUN_STORE: "memory",
        REPORT_SHEET: "google_sheets",
        GOOGLE_SERVICE_ACCOUNT_KEY_FILE: "/keys/report.json",
        GOOGLE_SHEETS_SPREADSHEET_ID: "https://docs.google.com/spreadsheets/d/1aBcD/edit",
      }),
    ).toThrow("GOOGLE_SHEETS_SPREADSHEET_ID");
  });

  it("posts marketing and support messages to their own Slack channels when set", () => {
    const { teamChat } = loadConfiguration({
      ...required,
      RUN_STORE: "memory",
      TEAM_CHAT: "slack",
      SLACK_BOT_TOKEN: "xoxb-test-token",
      SLACK_LEADS_CHANNEL: "C0LEADS",
      SLACK_MARKETING_CHANNEL: "C0MARKETING",
      SLACK_SUPPORT_CHANNEL: "C0SUPPORT",
      SLACK_SIGNING_SECRET: "test-slack-signing-secret",
    });

    expect(teamChat).toMatchObject({
      channels: { leads: "C0LEADS", marketing: "C0MARKETING", support: "C0SUPPORT" },
    });
  });

  it.each([
    ["not JSON", "{collins"],
    ["not an object of user ids", '{"collins-odhiambo":"Collins"}'],
  ])("refuses Slack user ids that are %s", (_case, value) => {
    const error = captureConfigurationError(() =>
      loadConfiguration({ ...required, RUN_STORE: "memory", SLACK_USER_IDS: value }),
    );

    expect(error.issues).toEqual([expect.stringMatching(/^SLACK_USER_IDS[.:]/)]);
  });

  it("names every missing Slack setting", () => {
    const error = captureConfigurationError(() =>
      loadConfiguration({ ...required, RUN_STORE: "memory", TEAM_CHAT: "slack" }),
    );

    expect(error.issues).toEqual([
      "SLACK_BOT_TOKEN: is required when TEAM_CHAT is slack",
      "SLACK_LEADS_CHANNEL: is required when TEAM_CHAT is slack",
      "SLACK_SIGNING_SECRET: is required when TEAM_CHAT is slack",
    ]);
  });

  it("reads the Brevo settings", () => {
    const { email } = loadConfiguration({
      ...required,
      RUN_STORE: "memory",
      EMAIL_SENDER: "brevo",
      BREVO_API_KEY: "xkeysib-test",
      EMAIL_FROM_ADDRESS: "replies@halden-roofing.example",
    });

    expect(email).toEqual({
      adapter: "brevo",
      apiKey: "xkeysib-test",
      fromAddress: "replies@halden-roofing.example",
      timeoutMilliseconds: 15_000,
    });
  });

  it("names every missing Brevo setting and refuses a bad sender address", () => {
    const missingSettings = captureConfigurationError(() =>
      loadConfiguration({ ...required, RUN_STORE: "memory", EMAIL_SENDER: "brevo" }),
    );
    const badAddress = captureConfigurationError(() =>
      loadConfiguration({ ...required, RUN_STORE: "memory", EMAIL_FROM_ADDRESS: "replies" }),
    );

    expect(missingSettings.issues).toEqual([
      "BREVO_API_KEY: is required when EMAIL_SENDER is brevo",
      "EMAIL_FROM_ADDRESS: is required when EMAIL_SENDER is brevo",
    ]);
    expect(badAddress.issues).toEqual(["EMAIL_FROM_ADDRESS: must be an email address"]);
  });

  it("reads the Buffer settings and names any that are missing", () => {
    const { postScheduler } = loadConfiguration({
      ...required,
      RUN_STORE: "memory",
      POST_SCHEDULER: "buffer",
      BUFFER_API_KEY: "test-buffer-key",
      BUFFER_LINKEDIN_CHANNEL_ID: "linkedin-channel-1",
    });
    const missingSettings = captureConfigurationError(() =>
      loadConfiguration({ ...required, RUN_STORE: "memory", POST_SCHEDULER: "buffer" }),
    );

    expect(postScheduler).toEqual({
      adapter: "buffer",
      apiKey: "test-buffer-key",
      channelIds: { linkedin: "linkedin-channel-1" },
      timeoutMilliseconds: 15_000,
    });
    expect(missingSettings.issues).toEqual([
      "BUFFER_API_KEY: is required when POST_SCHEDULER is buffer",
      "BUFFER_LINKEDIN_CHANNEL_ID: is required when POST_SCHEDULER is buffer",
    ]);
  });

  it("reads the escalation timing", () => {
    const { replies } = loadConfiguration({
      ...required,
      RUN_STORE: "memory",
      REPLY_ESCALATION_MINUTES: "30",
      ESCALATION_CHECK_SECONDS: "15",
    });

    expect(replies).toEqual({ escalationMinutes: 30, escalationCheckMilliseconds: 15_000 });
  });
});

describe("loadModelConfiguration", () => {
  it("reads the model settings without a webhook secret or database", () => {
    expect(loadModelConfiguration({ OLLAMA_MODEL: "llama3.2:3b" })).toEqual({
      adapter: "ollama",
      baseUrl: "http://127.0.0.1:11434",
      model: "llama3.2:3b",
      timeoutMilliseconds: 120_000,
    });
  });

  it("requires a Gemini key when Gemini is chosen", () => {
    const error = captureConfigurationError(() =>
      loadModelConfiguration({ MODEL_PROVIDER: "gemini" }),
    );

    expect(error.issues).toEqual(["GEMINI_API_KEY: is required when MODEL_PROVIDER is gemini"]);
  });

  it("reports invalid model settings by name", () => {
    const error = captureConfigurationError(() =>
      loadModelConfiguration({ MODEL_TIMEOUT_SECONDS: "0" }),
    );

    expect(error.issues).toEqual([expect.stringMatching(/^MODEL_TIMEOUT_SECONDS: /)]);
  });
});

describe("loadEmbeddingConfiguration", () => {
  it("embeds with Nomic in Ollama unless told otherwise", () => {
    expect(loadEmbeddingConfiguration({})).toEqual({
      adapter: "ollama",
      baseUrl: "http://127.0.0.1:11434",
      model: "nomic-embed-text",
      timeoutMilliseconds: 120_000,
    });
  });

  it("embeds with Gemini when chosen, with the key", () => {
    expect(
      loadEmbeddingConfiguration({ EMBEDDINGS: "gemini", GEMINI_API_KEY: "test-gemini-key" }),
    ).toEqual({
      adapter: "gemini",
      apiKey: "test-gemini-key",
      model: "gemini-embedding-2",
      timeoutMilliseconds: 120_000,
    });
    const error = captureConfigurationError(() =>
      loadEmbeddingConfiguration({ EMBEDDINGS: "gemini" }),
    );
    expect(error.issues).toEqual(["GEMINI_API_KEY: is required when EMBEDDINGS is gemini"]);
  });

  it("needs nothing for the offline hashing embedder", () => {
    expect(loadEmbeddingConfiguration({ EMBEDDINGS: "hashing" })).toEqual({ adapter: "hashing" });
  });
});
