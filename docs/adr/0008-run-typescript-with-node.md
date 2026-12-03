# 0008. Run TypeScript directly with Node

Date: 2026-12-03
Status: Proposed

## Context

The service is written in TypeScript and needs a way to run in development and in Docker. Common options are a build step with `tsc`, a bundler, or a runner such as `tsx`. Each adds a tool or an output folder.

## Decision

- Run the service with Node's built-in type stripping: `node src/main.ts`. Node 22.18 and later, and Node 24, do this without flags.
- Type checking stays separate: `tsc --noEmit`, run by `pnpm check`.
- Relative imports use the `.ts` extension. `tsconfig` sets `allowImportingTsExtensions` and `erasableSyntaxOnly`, so the compiler rejects syntax Node cannot strip (enums, namespaces, constructor parameter properties).
- Local settings are loaded with Node's `--env-file-if-exists=.env` flag. No `dotenv` package.
- Development restarts on change with `node --watch`.

## Consequences

- No build output, no extra runner, no source maps to manage.
- Plain objects and union types replace enums.
- If a feature ever needs syntax Node cannot strip, this decision is revisited.
