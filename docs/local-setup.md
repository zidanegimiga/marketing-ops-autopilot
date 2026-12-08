# Local setup

## Requirements

- Node 22 or later and pnpm 10 (`corepack enable` sets up the pinned version)
- Docker, for Postgres and n8n
- Ollama, for the AI steps: the desktop app on macOS and Windows, or the `ollama` Compose profile on Linux

## First run

```bash
pnpm install
cp .env.example .env
```

Fill in the empty values in `.env`:

- `POSTGRES_PASSWORD`: any local password.
- `DATABASE_URL`: `postgres://autopilot:<password>@127.0.0.1:5432/autopilot`.
- `WEBHOOK_SIGNING_SECRET`: the output of `openssl rand -hex 32`.
- `CONSOLE_API_TOKEN`: another `openssl rand -hex 32`.

Then start Postgres, create the tables and run the service:

```bash
pnpm db:up
pnpm migrate
pnpm dev:automation
```

`curl http://127.0.0.1:3000/health` answers 200 once the database is reachable.

To run without Postgres, set `RUN_STORE=memory`. Runs are then lost when the service stops.

## Model

The AI steps use Ollama by default. To use Gemini instead, set these in `.env`:

```bash
MODEL_PROVIDER=gemini
GEMINI_API_KEY=<your key from https://aistudio.google.com/apikey>
```

Or Groq:

```bash
MODEL_PROVIDER=groq
GROQ_API_KEY=<your key from https://console.groq.com/keys>
```

Groq's free plan allows about 30 requests and 8,000 tokens a minute for its default model, `openai/gpt-oss-20b`. Runs that hit the limit are retried, and the evaluations stop at the limit rather than scoring cases as failed.

Or the Anthropic API, which is paid per token:

```bash
MODEL_PROVIDER=anthropic
ANTHROPIC_API_KEY=<your key from https://platform.claude.com/settings/keys>
```

It runs at `ANTHROPIC_EFFORT=low` unless you raise it. Raise it only where an evaluation shows the extra cost buys better answers.

For Ollama, pull the model named in `OLLAMA_MODEL` once:

```bash
ollama pull qwen2.5:7b
```

On Linux without the desktop app, start Ollama in Docker and pull the model inside it:

```bash
docker compose --file infra/docker-compose.yml --env-file .env --profile ollama up --detach ollama
docker compose --file infra/docker-compose.yml --env-file .env exec ollama ollama pull qwen2.5:7b
```

The first request after Ollama starts loads the model into memory and can take a minute. `MODEL_TIMEOUT_SECONDS` allows for that.

## Knowledge base

Past approved posts are kept in Postgres with their embeddings, so new drafts can be shown similar past ones. Embeddings use `nomic-embed-text` in Ollama by default; pull it once:

```bash
ollama pull nomic-embed-text
```

Then create the tables and index the sample posts, and the support policies, FAQs and past replies:

```bash
pnpm migrate
pnpm knowledge:index
```

`pnpm evaluate knowledge-retrieval` checks that search finds the right post for questions worded differently from it. With `EMBEDDINGS=hashing` everything runs without a model, with weaker matches. After changing `EMBEDDINGS` or the model, run `pnpm knowledge:index` again.

The database image includes pgvector. If your Postgres volume was created with the earlier `postgres:16-alpine` image, the data opens as it is, but text indexes built under Alpine may sort differently. Rebuild them once after `pnpm db:up`:

```bash
docker compose --file infra/docker-compose.yml --env-file .env exec postgres sh -c 'psql --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" --command "reindex database \"$POSTGRES_DB\""'
```

## Content drafts

A new blog post or transcript sent to the `repurpose-content` webhook becomes two LinkedIn posts, a newsletter section and an email, drafted with the closest past approved pieces as examples. Each draft is checked before anyone sees it (length, figures and links only from the source, no placeholders or hype); a draft that still fails after one more try is withheld and the review message says why. After `pnpm migrate`, with the knowledge base indexed and the service running:

```bash
pnpm send-webhook repurpose-content fixtures/blog-posts/sagging-ceiling-boards.json
```

The drafts are posted in a thread in the marketing channel (`SLACK_MARKETING_CHANNEL`, or the leads channel when it is not set) with **Approve**, **Edit** and **Reject**. The buttons use the same interactivity address as the lead replies, so the Slack app needs no change. An approved draft is added to the knowledge base, so it becomes an example for the next post. With `TEAM_CHAT=log` the drafts appear in the service log instead.

An approved LinkedIn post is also scheduled: it takes the first free weekday slot at 09:00 in `TIME_ZONE` at least an hour away, and its Slack message says when it goes out. With `POST_SCHEDULER=log` the post is written to the service log. To queue it in Buffer, set `POST_SCHEDULER=buffer` with a Buffer API key (Settings, API) and the LinkedIn channel's id, which is in the channel's address in Buffer. Newsletter sections and emails stay approved in the table for the newsletter.

`pnpm evaluate content-drafting` drafts from the three sample sources and reports what was withheld.

## Support triage

Reviews and support emails are classified by sentiment, topic and urgency, and a reply is drafted from the closest policies, FAQs and past replies in `fixtures/knowledge/support.json`, naming the sources it relies on. Every reply is checked before anyone sees it: figures only from the cited sources or the customer's message, no promise of money unless a cited policy makes it, and no contact details in a public reply. A reply that still fails after one more try is withheld.

To triage a sample review, after `pnpm migrate` and `pnpm knowledge:index`, with the service running:

```bash
pnpm send-webhook triage-feedback fixtures/feedback/leak-after-repair-review.json
```

A negative item, or an email that needs an answer, is posted to the support channel (`SLACK_SUPPORT_CHANNEL`, or the leads channel when it is not set) with the customer's HubSpot history when an email or phone matches, and the drafted reply with the sources it relies on. Praise is only recorded. With `TEAM_CHAT=log` the alert appears in the service log.

The alert has buttons. For an email with a drafted reply, **Send** emails it to the customer through the email sender (`EMAIL_SENDER`, Brevo or the log), and **Edit** opens it in a form first. An email without a draft gets **Write reply** instead. **Mark as replied** is for reviews, answered on Google or Facebook, and for anything answered by phone. The first response is recorded with who gave it and when, the buttons are replaced by that line, and the message says how long the customer waited. A second press finds the first response and changes nothing.

`pnpm evaluate feedback-triage` checks the classification on invented reviews and emails, and `pnpm evaluate support-reply` checks the drafted replies and the sources they cite.

## HubSpot and Slack

Without accounts, leads go to an in-memory CRM and Slack messages go to the service log. To use the real ones, fill in the HubSpot and Slack settings in `.env` (the comments there list the scopes each app needs), set `CRM=hubspot` and `TEAM_CHAT=slack`, then create the custom deal properties once:

```bash
pnpm hubspot:setup
```

Run it again if someone deletes or changes one of those properties in HubSpot; it only creates what is missing.

### Buttons in Slack

The Send, Edit and Mark as sent buttons call the service back, so Slack needs a public address for it. Locally, a tunnel such as `cloudflared tunnel --url http://127.0.0.1:3000` gives one. In the Slack app settings, turn on Interactivity and set the request URL to `https://<tunnel address>/slack/interactions`, then copy the signing secret from Basic Information into `SLACK_SIGNING_SECRET`.

Each press shows up in the console as a `send-lead-reply` run. A lead nobody answers within `REPLY_ESCALATION_MINUTES` gets an `escalate-lead-reply` run, which posts in the alert's thread. Set `REPLY_ESCALATION_MINUTES=1` to see one without waiting two hours.

### Email

With `EMAIL_SENDER=log`, Send writes the email to the service log. To send for real, set `EMAIL_SENDER=brevo` with a Brevo API key and a sender address verified in Brevo. The free plan allows 300 emails a day.

## Operations console

With the service running, in a second terminal:

```bash
pnpm dev:console
```

Open http://127.0.0.1:5173 and paste `CONSOLE_API_TOKEN`. The console's dev server passes `/api` on to the service on `HTTP_PORT`, so the browser never calls the service directly. The token stays in the tab until it closes.

The page shows the week's time saved, every run newest first with its failure, and a run's steps when you open it. A dead-lettered run has a Resend button: fix the cause first, such as pulling a missing Ollama model, then resend.

If the service stops while a run is in progress, from a crash or a forced stop, the next start moves that run to the dead-letter list with the reason "The service stopped during this run". Resend it to finish; steps that had succeeded are not repeated.

`pnpm build:console` builds it into `apps/console/dist`, and `pnpm --filter @autopilot/console preview` serves that build with the same proxy.

## Console API

The operations console reads runs from the service under `/api/console`, with the token as a bearer token:

```bash
curl -H "Authorization: Bearer $CONSOLE_API_TOKEN" http://127.0.0.1:3000/api/console/summary
```

| Route | What it answers |
| --- | --- |
| `GET /api/console/runs` | Runs newest first. `status`, `workflow`, `limit` (up to 200) and `before` (the `next` value from the previous page) narrow it down. |
| `GET /api/console/runs/:id` | One run with its input and every step, including the last error of a failed step. |
| `POST /api/console/runs/:id/resend` | Runs a dead-lettered run again from the step that failed. 409 for any other run. |
| `GET /api/console/summary` | This week's minutes saved, runs by workflow and status, and how many runs wait in the dead-letter list. |

## Checks

Every pull request runs `pnpm check`, the Postgres tests and the journeys in GitHub Actions (`.github/workflows/checks.yml`). Locally:

| Command | What it runs | Needs |
| --- | --- | --- |
| `pnpm check` | Biome, TypeScript, unit tests | nothing |
| `pnpm test:integration` | Postgres repository tests | Postgres |
| `pnpm test:journeys` | The console in Chromium against the service, with the model faked | Chromium, installed once with `pnpm --filter @autopilot/console exec playwright install chromium` |
| `pnpm evaluate` | Evaluations of the AI steps against the configured model | Ollama and the model, or a Gemini, Groq or Anthropic key |

`pnpm evaluate contact-extraction` runs a single evaluation. Each case prints pass or FAIL with its time, failed checks are listed under the case, and the command exits non-zero when an evaluation falls below its threshold. Cases live in `fixtures/evaluations/`.

`pnpm test:journeys` starts its own service, console build and fake model on ports 3100, 4173 and 11500, and never reads `.env`. A failed journey keeps a trace in `apps/console/test-results/`; open it with `pnpm --filter @autopilot/console exec playwright show-trace <trace.zip>`.

## Weekly report

The weekly report starts from each platform's CSV export, one folder per week. To see the report table for the sample exports:

```bash
pnpm report:table --week 2026-11-30
```

`--exports <folder>` reads your own exports instead, laid out the same way as `fixtures/marketing-exports/`: a folder per week named by its Monday, with the five files listed in its README. An export for the wrong dates, or with a renamed column, is refused with the file and what is wrong.

The service reads from `MARKETING_EXPORTS_DIRECTORY`, the sample exports unless set. To run the whole report for a week, with the service running:

```bash
echo '{"week": "2026-11-30"}' > /tmp/week.json
pnpm send-webhook weekly-report /tmp/week.json
```

It saves the table, writes the summary with the model, and posts the report to `SLACK_MARKETING_CHANNEL`, or the leads channel when that is empty. With `TEAM_CHAT=log` the message is in the service log. Leave out `week` to report the week that just ended. The run shows in the console; if an export was missing, put it in place and resend the run from there.

The message ends with the week's reviews and support emails: how many were negative, how long negative ones waited for a first response at the median, and the topics they were about, each beside last week's figures. They come from the triaged items in the run store.

`pnpm evaluate report-summary` checks the summary against three invented weeks.

With `REPORT_SHEET=google_sheets`, the last step copies every stored week to a Google Sheet that a Looker Studio dashboard reads. Setting up the Google side and the dashboard is in [weekly-report-dashboard.md](weekly-report-dashboard.md). With the default, `none`, the step records that it skipped.

## n8n

n8n receives the website form and hands each lead to the service, hands each newly published blog post to the content drafting, and asks for the weekly report every Monday at 07:00 in `TIME_ZONE`. Fill in `FORM_SIGNING_SECRET` and `N8N_ENCRYPTION_KEY` in `.env` (each an `openssl rand -hex 32`), then, with the service running:

```bash
pnpm n8n:up
pnpm n8n:import
```

Open http://localhost:5678 and create the owner account the first time. The Lead follow-up, Content repurposing and Weekly report workflows are already published. To play the website and send a form through it:

```bash
pnpm send-form fixtures/website-form/storm-south-b.json
```

It answers 202 with the run id, and the run shows up in the console. A submission with a bad signature gets 401 from n8n and never reaches the service.

To play the website publishing a post, which starts the content drafting:

```bash
pnpm send-blog-post fixtures/blog-posts/sagging-ceiling-boards.json
```

The website signs it with `FORM_SIGNING_SECRET` like its forms, and the post id (the file name, unless `--post-id` is given) becomes the event id, so sending the same post twice drafts once.

The Support inbox and Google reviews workflows hand reviews and support emails to the triage. They need sign-ins that live in n8n, so the import leaves them unpublished. To turn them on:

1. In n8n, add an IMAP credential named "Support inbox" for the support mailbox, and a Google OAuth2 API credential named "Google Business Profile" with the scope `https://www.googleapis.com/auth/business.manage`.
2. Open each workflow, pick the credential in its first node or its Google request, and save.
3. For Google reviews, set `GOOGLE_BUSINESS_LOCATION` in `.env` to `accounts/<account id>/locations/<location id>` and restart n8n with `pnpm n8n:up`.
4. Publish both workflows.

Without these accounts, `pnpm send-webhook triage-feedback` plays what they send (see "Support triage" above).

After changing a workflow in the editor, write it back to `workflows/` and run the checks:

```bash
pnpm n8n:export
```

On Linux, n8n reaches the service through the Docker bridge, so the service must listen there instead of on `127.0.0.1`. Docker Desktop on macOS and Windows needs no change.

## Sending a test webhook

With the service running:

```bash
pnpm send-webhook <workflow> path/to/payload.json
```

The script signs the body with `WEBHOOK_SIGNING_SECRET` the same way n8n does, skipping n8n.
