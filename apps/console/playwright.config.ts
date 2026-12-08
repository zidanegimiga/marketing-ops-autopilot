import { defineConfig, devices } from "@playwright/test";
import {
  consoleToken,
  fakeOllamaUrl,
  model,
  ports,
  repositoryRoot,
  serviceUrl,
  webhookSecret,
} from "./e2e/settings.ts";

// The journeys run the built console against the real automation service.
// Runs are kept in memory and every integration logs instead of calling out,
// so nothing is needed but Node: no database, no model, no accounts. Only the
// model is faked, at the HTTP edge (e2e/fake-ollama.ts).
const serviceEnvironment = {
  NODE_ENV: "test",
  HTTP_HOST: "127.0.0.1",
  HTTP_PORT: String(ports.service),
  LOG_LEVEL: "warn",
  RUN_STORE: "memory",
  WEBHOOK_SIGNING_SECRET: webhookSecret,
  CONSOLE_API_TOKEN: consoleToken,
  TIME_ZONE: "Africa/Nairobi",
  MODEL_PROVIDER: "ollama",
  OLLAMA_BASE_URL: fakeOllamaUrl,
  OLLAMA_MODEL: model,
  MODEL_TIMEOUT_SECONDS: "10",
  EMBEDDINGS: "hashing",
  CRM: "memory",
  TEAM_CHAT: "log",
  EMAIL_SENDER: "log",
  POST_SCHEDULER: "log",
  REPORT_SHEET: "none",
};

export default defineConfig({
  testDir: "e2e",
  // One service holds every run, so the journeys take turns.
  workers: 1,
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  // The console polls every five seconds.
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://127.0.0.1:${ports.console}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: "node e2e/fake-ollama.ts",
      url: fakeOllamaUrl,
      env: { FAKE_OLLAMA_PORT: String(ports.fakeOllama) },
      reuseExistingServer: false,
    },
    {
      // Started with node directly, not the package script, so the repository's
      // .env is never read.
      command: "node src/main.ts",
      cwd: `${repositoryRoot}services/automation`,
      url: `${serviceUrl}/health`,
      env: serviceEnvironment,
      reuseExistingServer: false,
    },
    {
      // The build the team would deploy, with the same /api proxy as development.
      command: "vite build && vite preview",
      url: `http://127.0.0.1:${ports.console}`,
      env: { HTTP_PORT: String(ports.service) },
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
