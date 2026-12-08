# 0028. Console browser journeys

Date: 2026-12-04
Status: Proposed

## Context

The console's component tests (decision 0017) run in jsdom against a fake `ConsoleApi`. They cover each view, but not the parts between: the built bundle, the `/api` proxy, the bearer token, the service's routes, and a run going from failed to resent to finished. That last path is what the console is for (decision 0005), and it is the one a broken release would hurt most.

A test of that path needs a real browser, the real service, and a run that fails on purpose and then recovers. Real model calls would make it slow and different every time.

## Decision

### Libraries

| Library | Use | Why |
| --- | --- | --- |
| `@playwright/test` (exact version) | Drives Chromium through the console | Starts the servers a test needs, waits on what the page shows instead of on timers, and keeps a trace of every failed test. Pinned exactly because each release expects its own browser build |
| `@axe-core/playwright` | Checks pages against WCAG 2.2 AA | The console is used for long stretches by a small team; checking it in a browser catches contrast, labels and roles that jsdom cannot |

Both are development dependencies of the console only.

### What runs

- `pnpm test:journeys` builds the console, serves the build with `vite preview`, and starts the automation service with `node src/main.ts`. The service runs with `RUN_STORE=memory` and every integration set to `log` or `memory`, so the journeys need Node and Chromium and nothing else: no Postgres, no model, no accounts.
- Settings are passed to each process directly and the repository's `.env` is never read, so the journeys cannot reach a real account and cannot clash with a running copy: they use ports 3100, 4173 and 11500.
- Leads are sent with the repository's own signed webhook sender, the same way n8n sends them.

### The model is faked at the HTTP edge

A small server (`apps/console/e2e/fake-ollama.ts`) answers Ollama's `/api/chat` with fixed JSON for the invented lead, choosing the answer by the schema the service asks for. Tests can make reply drafting fail with Ollama's "model not found" answer, and read how many calls each step made.

The service keeps its real Ollama adapter, so the journeys also cover the adapter's request, how it reads errors, and the failure message a person sees in the console. A fake `ModelProvider` inside the service would have skipped all of that.

### Journeys

- A lead whose reply cannot be drafted lands in dead letters. The console shows it in the week's figures, says which step failed and why, and after the fix a resend finishes the run. The fake model's counts prove the enquiry was not read again and the reply was drafted once, and the steps list shows every step once.
- The selected run is kept in the address and survives a reload.
- A wrong token is refused and the form asks again.
- The sign-in form, and the console with a failed run open, have no WCAG 2.2 AA problems that axe can find.

## Consequences

- Chromium has to be installed once (`pnpm --filter @autopilot/console exec playwright install chromium`).
- The fake model knows one lead. A journey for another workflow needs its answers added to the fake.
- The journeys take a few seconds longer than they otherwise would because the console polls every five seconds; tests wait on what the page shows rather than shortening the polling.
- Nothing runs them automatically yet. They are a local check, like `pnpm test:integration`, until the repository has CI.
