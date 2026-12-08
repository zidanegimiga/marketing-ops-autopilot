# 0030. Continuous integration

Date: 2026-12-08
Status: Proposed

## Context

Every check in this repository has been run by hand: `pnpm check`, the Postgres tests and, since decision 0028, the console journeys. A pull request could be merged with any of them red, and the journeys and Postgres tests are the ones most often skipped because they need a browser or a database.

## Decision

- One GitHub Actions workflow, `.github/workflows/checks.yml`, on every pull request and on pushes to `main` and `dev`. Three jobs run side by side, and each must pass before a merge:

| Job | Runs | Needs |
| --- | --- | --- |
| Lint, types and unit tests | `pnpm check` | nothing |
| Postgres tests | `pnpm test:integration` | A Postgres service container from the same `pgvector/pgvector` image as Compose, so the knowledge base migration finds pgvector |
| Console journeys | `pnpm test:journeys` | Chromium, installed for the pinned Playwright version |

- pnpm comes from the `packageManager` field through corepack, which ships with Node 24. No third-party action is added; the workflow uses only GitHub's own `checkout`, `setup-node` and `upload-artifact`.
- The workflow can only read the repository (`permissions: contents: read`) and uses no secrets. The Postgres password exists only inside the job's throwaway container.
- A failed journey uploads the Playwright report, screenshots and traces for seven days, so it can be diagnosed from the run page.
- A newer push to the same branch cancels a run still going.
- `pnpm evaluate` stays out of CI: it needs a real model, and its scores belong to a model choice, not to a code change.

## Consequences

- Branch protection on `main` should require the three jobs. That is a setting on GitHub, not in the repository.
- A change to the Compose Postgres image should change the service image here too.
- Corepack is not bundled with Node 25 and later. Moving past Node 24 means installing pnpm another way.
