# 0007. Lint, format and dev tooling

Date: 2026-12-03
Status: Proposed

## Context

The repository needs one lint and format setup shared by the service, the console and the root scripts, plus the TypeScript compiler and Node type definitions. Fewer tools means fewer configs to keep in step.

## Decision

| Library | Use | Why |
| --- | --- | --- |
| `@biomejs/biome` | Lint and format | One binary and one `biome.json` for both jobs, fast, sorts imports, covers TypeScript and React without plugins |
| `typescript` | Type checking with `tsc --noEmit` | Strict mode settings live in `tsconfig.base.json`, shared by every package |
| `@types/node` (22.x) | Node type definitions | Matches the Node 22 baseline in the stack decision |
| `vitest` | Test runner | Already chosen in the stack decision; listed here with its version range |

ESLint with Prettier was the alternative. It has more rules, including type-aware ones, but needs several packages and two configs. Biome's recommended rules are enough for this project; if a type-aware rule is missed later, it can be added then with its own record.

Root scripts: `lint`, `format`, `typecheck`, `test`, `check` (all of them), `db:up`, `db:down`.

## Consequences

- One `pnpm check` before each commit.
- Editors need the Biome extension for format on save.
