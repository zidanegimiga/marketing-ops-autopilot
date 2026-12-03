# 0004. Model provider

Date: 2026-12-03
Status: Proposed

## Context

AI steps tidy leads, draft emails, summarise reports, repurpose content and classify reviews. The project should cost nothing to run and must never hold a real key in the repository.

## Decision

- One `ModelProvider` port: generate text, and generate structured output checked against a Zod schema, with a retry when the output does not parse.
- Adapters, chosen by `MODEL_PROVIDER`:
  - `ollama` (default): local, no key, no cost.
  - `groq` or `gemini` (optional): free hosted tiers, key read from a local env file I fill in myself.
  - `anthropic` (later): one more adapter and one config change.
  - `fake`: deterministic answers for tests.
- Every AI step has evaluation fixtures (inputs and expected properties) with a pass threshold, run as a separate test command against the configured provider.
- Numbers in generated text are never trusted: the report step checks each one against the source table before sending.
- Keys are never logged. Only `.env.example` is committed, with empty values.

## Consequences

- Local runs need Ollama and a few GB of disk for the model.
- Small local models are weaker at structured output, so schemas stay small and prompts strict.
- The model choice is settled after a first evaluation run and recorded as an update here.
