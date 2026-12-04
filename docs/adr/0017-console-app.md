# 0017. Console app

Date: 2026-12-04
Status: Proposed

## Context

The console (decision 0002: React with Vite) shows what the console API (decision 0016) answers: this week's time saved, every run with its status and failure, the steps of one run, and a Resend button for dead letters. Two or three people use it on a laptop. It should stay small, readable on screen in a recording, and tested like the service.

## Decision

### Libraries

| Library | Use | Why |
| --- | --- | --- |
| `react`, `react-dom` (19) | Views | Chosen in the stack decision |
| `vite`, `@vitejs/plugin-react` | Dev server, build, the proxy to the service | Chosen in the stack decision |
| `@tanstack/react-query` | Reading the API and resending | Caching, polling while runs are in progress, and refreshing the list after a resend, without hand-written effects that race each other |
| `zod` (its `zod/mini` build) | Checking every API answer | Already used by the service; a changed answer fails loudly at the edge instead of deep in a view. The mini build keeps only what the schemas use, which matters in a browser bundle |
| `@testing-library/react`, `@testing-library/user-event`, `@testing-library/dom`, `jsdom` | Component tests in Vitest | Tests click and read the page the way a person does |

Not added: a router (the console has one page; the selected run and the filters live in the URL query), a component kit and a CSS framework (plain CSS with custom properties is enough for one page and keeps the look plain).

### Structure

- The app talks to the service through a `ConsoleApi` port. The HTTP adapter checks answers with zod; tests use an in-memory fake, so no test needs the service or a mock server.
- The views are a sign-in form, the week summary, the run list and the run detail. The detail opens beside the list for the run named in `?run=`.
- Runs still in progress are polled every few seconds; nothing else polls.

### Access

- The person pastes the console token once. It is kept in `sessionStorage` and sent as a bearer token. A 401 clears it and shows the sign-in form again.
- In development and preview, Vite proxies `/api` to the service, so the browser only talks to the console's own origin. The proxy target follows `HTTP_PORT` from the environment or the repository's `.env`; nothing else is read from that file, so its `NODE_ENV` cannot turn a build into a development build.

### Look

- System fonts, near-black text on an off-white page, one dark green for actions, and status shown as a word with a coloured dot. Sections are separated by space and thin rules, not boxes.

## Consequences

- The console's answer schemas mirror the service's routes by hand. A route change needs both sides updated; the zod check makes a miss visible on the first request.
- Anyone with the token in their browser session can read lead details; closing the tab forgets it.
