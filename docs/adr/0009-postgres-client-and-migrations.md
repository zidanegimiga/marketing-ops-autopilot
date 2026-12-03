# 0009. Postgres client and migrations

Date: 2026-12-03
Status: Proposed

## Context

The run log, dead letters and later the report table live in Postgres. The service needs a client, a way to change the schema over time, and tests that run against a real Postgres.

Options considered for the client: `pg` with plain SQL, a query builder such as Kysely, or an ORM such as Prisma or Drizzle. For migrations: a migration library, the ORM's own tool, or a small runner over SQL files.

## Decision

- **Client: `pg`** (with `@types/pg`). Plain parameterised SQL inside the Postgres adapters only. The tables are few and the queries short, so a builder or ORM would add more to learn than it saves. Each adapter maps rows to domain types itself.
- **Migrations: numbered `.sql` files** in `services/automation/migrations/`, applied in name order by a small runner in the service. Each file runs in its own transaction and is recorded in a `schema_migrations` table. A Postgres advisory lock stops two runners applying the same file. Migrations are applied with `pnpm migrate`, not on service start.
- **Run store chosen by configuration:** `RUN_STORE=postgres` (default) or `RUN_STORE=memory` for running without a database.
- **Integration tests** run against the Postgres from `infra/docker-compose.yml`. Each test file creates its own schema, applies the migrations into it and drops it afterwards, so tests never touch real data and can run in parallel. They run with `pnpm test:integration`, separate from the fast unit tests.

## Consequences

- SQL is visible and reviewable; nothing is generated.
- Schema changes are forward only. A mistake is fixed by a new migration.
- Integration tests need Docker running and a database URL in `.env`.
