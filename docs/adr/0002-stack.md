# 0002. Stack

Date: 2026-12-03
Status: Proposed

## Context

The project needs a webhook API, AI steps, many integrations, a small web console and self-hosted workflow automation. It should run on a laptop for free and be easy to read.

## Decision

| Area | Choice | Why |
| --- | --- | --- |
| Language | TypeScript, strict mode, Node.js 22 LTS | One language for service and console; types across the boundary |
| Package manager | pnpm workspaces | Fast installs, one lockfile for `apps/*` and `services/*` |
| Service framework | Fastify | Raw body access for HMAC checks, schema-first routes, small |
| Validation | Zod | One schema for runtime checks and static types; used for config, webhooks and model output |
| Console | React with Vite | Small single-page app, fast dev server |
| Database | Postgres 16 in Docker | Run log, dead letters, report table; real constraints for idempotency |
| Tests | Vitest | Same runner for service and console, fast, TypeScript native |
| Workflows | n8n self-hosted in Docker | Visual flows for the video, free when self-hosted, exports to JSON |
| Local model | Ollama in Docker | No key and no cost; see the model decision |

Libraries not listed here (Postgres client or query builder, HTTP client, retry helper, Slack SDK, lint and format tools, console styling) each get their own record when their slice arrives.

## Consequences

- Everything runs with `docker compose up` plus `pnpm dev`.
- Fastify plugin style shapes the `api` layer; the domain and application layers stay framework free.
- Zod schemas become the single source for input shapes, including what the model is asked to return.
