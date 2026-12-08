# 0029. Anthropic adapter

Date: 2026-12-04
Status: Proposed

## Context

Decision 0004 plans the Anthropic API as one more model provider, added after the free ones. Ollama, Gemini and Groq (decisions 0011, 0013 and 0027) are behind the `ModelProvider` port already. The Anthropic API is paid per token; it is for runs where answer quality matters more than cost.

Its current models differ from the others in ways that matter to the adapter:

- Sampling settings such as `temperature` are not accepted. Depth is set with an effort level (`low` to `max`) instead, and the model thinks before answering.
- Structured output is `output_config.format` with a JSON schema. The API supports a subset of JSON Schema; length limits and similar keywords have to be moved into descriptions first.
- A request can be declined by the safety checks, with `stop_reason: "refusal"`. A server-side fallback can answer it with another model in the same call.

## Decision

- An `anthropic` adapter behind `ModelProvider`, chosen with `MODEL_PROVIDER=anthropic`. Ollama stays the default.
- It uses the official TypeScript SDK, `@anthropic-ai/sdk`, unlike the other adapters, which call their APIs with plain `fetch`.

| Library | Use | Why |
| --- | --- | --- |
| `@anthropic-ai/sdk` | Calls to the Messages API | It keeps the request shape current as the API changes, and it has a helper that turns a JSON schema into the subset the API accepts, the same transformation the API documents. Errors come back as a class per status, so classifying them needs no matching on messages. About 20 MB unpacked, with three small dependencies. |

- The SDK is given the service's `fetch`, so tests stand in for the server as they do for the other adapters, and its own retries are turned off (`maxRetries: 0`): the run log already retries transient failures with backoff, and two layers of retries would multiply. The address and the key are set from the service's configuration, so the SDK's own environment variables (`ANTHROPIC_BASE_URL` and the like) are not read.
- Each call sends the system messages as `system`, the rest as the conversation, `max_tokens` of 16,000, the configured effort, and the schema through the SDK's `jsonSchemaOutputFormat`. It sends no `temperature`. The answer is the text blocks joined, and it is still checked with Zod (decision 0011).
- Server-side fallback is on (`fallbacks: "default"`, beta `server-side-fallback-2026-07-01`), so a declined request is answered by the model the API picks for that kind of decline. The completion reports the model that answered. If the whole chain declines, the step fails permanently with the category.
- Errors: 429, 5xx and connection failures are transient; 401 and 403 name `ANTHROPIC_API_KEY`; 404 names the model; 402 says to check the account's billing; other 4xx answers are permanent. An answer stopped at `max_tokens` is permanent.
- Settings: `ANTHROPIC_API_KEY` (required when Anthropic is chosen, empty in `.env.example`), `ANTHROPIC_MODEL` (default `claude-opus-5-5`) and `ANTHROPIC_EFFORT` (default `low`). The calls here are short extractions, classifications and drafts that are checked in code; low effort is enough for them, and higher effort costs more tokens and time.

## Consequences

- The best answers of the four providers, at a cost per run. The evaluations are the way to see whether that is worth it for a given step.
- One dependency more, and the one adapter that does not look like the others. The port keeps that difference inside the adapter.
- Requests leave the machine, as with Gemini and Groq.
