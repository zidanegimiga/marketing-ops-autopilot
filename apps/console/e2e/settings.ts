import { fileURLToPath } from "node:url";

// Everything the journeys start runs on its own ports, so a service or console
// already running for development is left alone. The secrets are made up for
// the journeys and work nowhere else.
export const ports = { service: 3100, console: 4173, fakeOllama: 11500 } as const;

export const consoleToken = "journeys-console-token-used-only-in-browser-tests";
export const webhookSecret = "journeys-webhook-secret-used-only-in-browser-tests";
export const model = "journeys-model";

export const repositoryRoot = fileURLToPath(new URL("../../../", import.meta.url));

export const serviceUrl = `http://127.0.0.1:${ports.service}`;
export const fakeOllamaUrl = `http://127.0.0.1:${ports.fakeOllama}`;
