# Plan

## The business

Halden Roofing & Exteriors is a roofing and gutter company in Nairobi, Kenya. Twelve staff, three sales reps, a service area that runs across the county, and most of its work comes from storm damage, inspections and replacements. Leads arrive from the website form, Google Ads and Meta Ads. The owner wants every lead answered fast, a weekly report nobody has to build by hand, steady content from the blog, and early warning on unhappy customers.

All names, people, addresses and numbers in this repository are invented.

## What gets built

Four workflows and an operations console.

| Workflow                   | Trigger                     | Result                                                                                                                                                                              | Measure                                  |
| -------------------------- | --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| Lead follow-up             | Website form webhook        | Lead cleaned, enriched, scored, routed; contact and deal in HubSpot; rep gets a Slack message with a drafted email and Send / Edit buttons; escalation after 2 hours                | Time to first reply                      |
| Weekly marketing report    | Monday 7:00 schedule        | GA4, Google Ads, Meta Ads, HubSpot and email results in one table; a written summary whose every number is checked against the table; posted to Slack and a Looker Studio dashboard | Hours of manual reporting saved          |
| Content repurposing        | New blog post or transcript | LinkedIn posts, a newsletter section and a short email in the brand voice; approved in Slack; scheduled through Buffer                                                              | Pieces published per source              |
| Reviews and support triage | New review or support email | Sentiment, topic and a drafted reply; negative items go to Slack with the customer's HubSpot history; themes feed the weekly report                                                 | Time to first response on negative items |
| Operations console         | Always on                   | Every run with status and failure reason, a dead-letter list, a resend button and a "time saved this week" figure                                                                   |                                          |

## How it fits together

```
website form ──HMAC──> n8n ──HMAC──> automation service ──> HubSpot, Slack, Buffer, Brevo
                                         │
                                         ├── model provider (Ollama by default)
                                         └── Postgres: runs, dead letters, report table,
                                             knowledge base (pgvector)
                                                  │
                                              console (reads runs, triggers resend)
```

n8n owns triggers, schedules and the visible flow. The automation service owns the rules, the model calls, the integrations and the record of every run. Keeping the logic in the service means it is typed, tested and versioned, and the n8n workflows stay thin enough to read on screen.

## Repository layout

```
apps/console            operations console (React, Vite)
services/automation     webhook API, use cases, adapters, run log
workflows/              n8n workflows exported as JSON
infra/                  Docker Compose for Postgres, n8n, Ollama
fixtures/               invented leads, reviews, ad exports, blog posts
docs/adr/               decision records
docs/                   plan and guides
```

Inside the service each feature is a module with the same four layers: `domain` (pure rules), `application` (use cases and ports), `adapters` (one per vendor, registered in a registry), `api` (routes and schemas). One composition root wires everything from validated configuration.

## Build order

Each step is one reviewed slice with its own tests.

1. Repository skeleton: workspace, TypeScript config, lint, test runner, `.gitignore`, `.env.example`, Docker Compose with Postgres.
2. Configuration loading and validation, composition root, health route.
3. Run log: tables, repository, idempotency keys, retry with backoff, dead-letter list.
4. Webhook intake with HMAC verification.
5. Model port with Ollama adapter, a fake adapter for tests, and the evaluation harness.
6. Lead follow-up domain: enrichment chain, scoring and routing strategies, with fixtures.
7. Lead follow-up integrations: HubSpot and Slack adapters (fakes first, then real free accounts), drafted email, Send / Edit buttons, escalation timer.
8. Operations console: run list, failure reasons, dead letters, resend, time saved.
9. n8n workflow for lead follow-up, exported to `workflows/`.
10. Weekly report: sample exports, report table, model summary, number check, Slack post, Google Sheet mirror, Looker Studio.
11. Content repurposing: knowledge base in Postgres with pgvector, an embeddings port (Gemini and Ollama adapters), a retrieval evaluation; past approved posts retrieved by topic so new posts match the brand voice; generation, Slack approval, Buffer scheduling.
12. Reviews and support triage: classification; policies, FAQs and similar past replies retrieved from the knowledge base, with the drafted reply citing its sources in Slack; HubSpot history; themes into the report.
13. More hosted model adapters (Groq), then the Anthropic adapter. Gemini is already in.
14. Demo polish: seed script, the HubSpot field-change failure scenario, recording notes in `.private/`.

The lead follow-up and the console come first because they carry most of the video: a form submission, a Slack message within a minute, a broken run, a fix, a resend.

## Free tiers

- Model: Ollama locally by default. Groq or Gemini free tier optional. Anthropic later.
- HubSpot free CRM, a free Slack workspace, Brevo free plan, Buffer free plan, Looker Studio.
- GA4, Google Ads and Meta Ads start from invented CSV exports shaped like the real ones, behind the same ports as the live APIs.
- Every vendor also has a fake adapter, so the whole demo runs offline with no accounts.

## Open questions

- Brevo or Mailchimp for email results. Leaning Brevo for its free API access.
- Which Ollama model. Leaning `qwen2.5:7b` for structured output, `llama3.2:3b` as the lighter fallback. Settled in the model ADR after a quick evaluation run.
