import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The browser only talks to the console's own origin; /api goes on to the
// automation service on the port it listens on. Only HTTP_PORT is taken from
// the repository's .env: Vite's own loader would also pick up NODE_ENV there
// and build React in development mode.
function servicePort(): string {
  const envFile = new URL("../../.env", import.meta.url);
  const fromFile = existsSync(envFile)
    ? parseEnv(readFileSync(envFile, "utf8")).HTTP_PORT
    : undefined;
  return process.env.HTTP_PORT || fromFile || "3000";
}

export default defineConfig(() => {
  const proxy = { "/api": `http://127.0.0.1:${servicePort()}` };
  return {
    plugins: [react()],
    server: { host: "127.0.0.1", port: 5173, strictPort: true, proxy },
    preview: { host: "127.0.0.1", port: 4173, strictPort: true, proxy },
  };
});
