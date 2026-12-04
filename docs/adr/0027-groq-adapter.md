# 0027. Groq adapter

Date: 2026-12-04
Status: Proposed

## Context

Decision 0004 lists Groq as an optional hosted provider next to Gemini (decision 0013). Groq serves open-weight models fast, has a free plan, and gives a second hosted choice when the Gemini free tier is rate limited during a recording. Every piece of data in this project is invented.

Groq's API follows the OpenAI chat completions shape. It has two ways to ask for JSON:

- `json_schema` with `strict: true`: the answer always fits the schema, but every property must be required and every object closed. The schemas here come from Zod and have optional fields, length limits and closed lists that strict mode does not accept as they are.
- `json_schema` without strict: the model is given the schema and Groq checks the answer. When the answer does not fit, Groq answers 400 instead of returning it.

## Decision

- A `groq` adapter behind the `ModelProvider` port, chosen with `MODEL_PROVIDER=groq`. Ollama stays the default.
- Plain `fetch` against `POST https://api.groq.com/openai/v1/chat/completions`, like the other adapters. The key is sent as `Authorization: Bearer`, never in the URL, and error messages name the setting, never the key.
- Structured output uses `response_format: { type: "json_schema", json_schema: { name, schema, strict: false } }` with the same Zod schema as the other providers, without its `$schema` line. The answer is still checked with Zod (decision 0011). Rewriting every schema for strict mode would make Groq the one provider whose schemas differ.
- A 400 that says the generated JSON did not fit the schema is an answer that did not fit, not a broken request. The adapter returns it as an answer (Groq's failed text when it sends it, otherwise empty), so the existing check asks once more with the problems listed and withholds after that, as it does for every provider.
- Errors: 429, 498 (capacity) and 5xx are transient; 401 and 403 name `GROQ_API_KEY`; 404 names the model; other 4xx answers are permanent. A `finish_reason` of `length` is permanent with a message saying the answer was cut off.
- Settings: `GROQ_API_KEY` (required when Groq is chosen, empty in `.env.example`) and `GROQ_MODEL`, default `openai/gpt-oss-20b`. It is a production model on Groq, supports structured output, and is on the free plan.
- The model settings are now built per provider from a list, each saying which variable it needs, so a missing key names the right setting and the next provider is one more entry.

## Consequences

- A second hosted model for evaluations and demo runs, with nothing to install.
- Free plan limits are per organization and much lower than the paid ones (Groq's rate limit page lists 30 requests a minute and 8,000 tokens a minute for this model). A 429 is retried with backoff by the run log, like Gemini's.
- `openai/gpt-oss-20b` is a reasoning model. Its reasoning is spent before the answer and counts toward the limits, so calls take longer than the token count of the answer suggests.
- Requests leave the machine. That is acceptable only because the data is invented.
