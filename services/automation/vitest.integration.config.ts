import { existsSync } from "node:fs";
import { defineConfig } from "vitest/config";

// Integration tests read the database URL from the repository's .env.
const environmentFile = new URL("../../.env", import.meta.url);
if (existsSync(environmentFile)) {
  process.loadEnvFile(environmentFile);
}

export default defineConfig({
  test: {
    name: "automation-integration",
    include: ["src/**/*.integration.test.ts"],
    testTimeout: 15_000,
    hookTimeout: 15_000,
  },
});
