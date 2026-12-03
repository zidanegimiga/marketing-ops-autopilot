# 0003. Ports, adapters and feature modules

Date: 2026-12-03
Status: Proposed

## Context

The demo talks to a model, a CRM, chat, email, two ad platforms, analytics, a scheduler and storage. Most of these will start as fakes or sample files and later become real free accounts. Changing a vendor must not mean changing business code.

## Decision

- **Feature modules.** `leads`, `reporting`, `content`, `triage` and `runs` each have the same layers:
  - `domain`: pure rules and types, no I/O.
  - `application`: use cases and the ports they need.
  - `adapters`: one implementation per vendor, plus a fake for tests.
  - `api`: routes and request schemas.
- **Registries.** Each port has a registry mapping a name to an adapter factory. Configuration names the adapter (`MODEL_PROVIDER=ollama`, `CRM_PROVIDER=hubspot`); the composition root looks it up. Swapping a vendor is a config change.
- **Strategy** for lead scoring and rep routing, so rule sets can be swapped and compared.
- **Chain of responsibility** for lead enrichment: each step (normalise, company size from email domain, service area from ZIP, duplicate check) takes a lead and passes it on.
- **One composition root per app.** Clients are created there from configuration and passed in. No singletons, no clients created inside functions.
- **Configuration** read from the environment once at startup and validated with a schema; the app refuses to start on invalid config.

## Consequences

- Use cases are tested with fake adapters and no network.
- More files than a single script would need. Each stays small and does one thing.
- Adding the Anthropic adapter later is one file, one registry entry and one config value.
