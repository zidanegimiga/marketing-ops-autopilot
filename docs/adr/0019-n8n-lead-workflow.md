# 0019. n8n lead workflow

Date: 2026-12-04
Status: Proposed

## Context

n8n owns triggers and the visible flow; the service owns the rules and the record of every run (decision 0002 and the plan). The first n8n workflow takes a submission from the website's form and hands it to the lead follow-up webhook, signed as decision 0010 requires. It has to be readable on screen, checked into the repository, and set up on a fresh machine without clicking through the n8n editor.

## Decision

### Running n8n

- `n8nio/n8n:3.4.3`, the current stable release, in the Compose file under an `n8n` profile, so `pnpm db:up` still starts Postgres alone. `pnpm n8n:up` starts it.
- Bound to `127.0.0.1` like every other port. It stores its own data in SQLite on a named volume; its executions are throwaway and the run log in Postgres is the record that matters.
- n8n reaches the service at `host.docker.internal`. Docker Desktop on macOS and Windows forwards that to the host's loopback. On Linux the service must listen on the Docker bridge (`HTTP_HOST=0.0.0.0` behind a firewall, or the bridge address).
- Telemetry, personalisation questions and version checks are turned off. The editor asks for an owner account on first visit; that account stays in the volume.

### The workflow

Website form (webhook) → check the form signature → shape the lead → sign for the service → send to the automation service → pass on the service's answer.

- **The form leg is signed too.** The website's form plugin signs each submission with `FORM_SIGNING_SECRET`: `x-form-signature: t=<unix seconds>,v1=<hex HMAC SHA-256 of "<t>.<raw body>">`, at most 5 minutes old. The Webhook node keeps the raw body so the check covers the exact bytes. Unsigned or wrongly signed submissions get 401 and never reach the service.
- **The submission id becomes the event id** (`website-form-<id>`), so a form that posts twice starts one run.
- **Blank fields are dropped** and `utm_source` picks the lead source (Google or Meta ads, otherwise the website).
- **The service's answer is passed on:** 202 or 200 with the run id, 422 when the lead is not usable. Anything else becomes 502. If the service cannot be reached after three tries, two seconds apart, the form gets 503.

### Secrets

- Signing happens in Code nodes with Node's `crypto`, reading the two secrets through `$env`. The container gets `N8N_BLOCK_ENV_ACCESS_IN_NODE=false`, `NODE_FUNCTION_ALLOW_BUILTIN=crypto`, and only the two secrets it needs from `.env`.
- Not the Crypto node: its HMAC secret lives in an n8n credential that has to be created by hand in the editor, and it cannot compare signatures in constant time. Code nodes keep setup to one command, keep `.env` the single place for secrets, and can be tested.
- The exported workflow holds variable names, never values, and no credentials. A test checks that.

### Keeping the workflow in the repository

- `workflows/` holds one file per workflow. `pnpm n8n:import` loads them and publishes them; `pnpm n8n:export` writes them back after an edit in the editor, keeping only what another n8n needs (id, name, nodes, connections, settings) so diffs show real changes.
- Workflow ids are fixed 16-character ids, so importing again updates the workflow instead of adding a copy.
- Biome skips `workflows/`: the files are n8n's format, and the code inside them is tested instead. The test runs each Code node with the inputs n8n gives it, and checks the signature it makes with the service's own verifier.

## Consequences

- Any workflow in this n8n can read the two secrets. Acceptable for a single-owner instance on localhost; a shared n8n would use credentials and an external secrets store instead.
- Editing a Code node in the editor needs an export and a test run before it is committed.
- Upgrading n8n means changing the pinned version and running the import and an end-to-end send again.
