# 0025. Scheduling approved posts and the publish trigger

Date: 2026-12-04
Status: Proposed

## Context

Decision 0024 drafts pieces from a new blog post and lets the team approve them in Slack. Approved pieces wait in the `content_drafts` table. Two things are left: approved LinkedIn posts should go out on their own, and a new post should start the drafting without anyone running a command.

Buffer schedules posts to LinkedIn and other networks. Its API is GraphQL at `https://api.buffer.com`, with a personal API key sent as `Authorization: Bearer`. The free plan includes one key, 150 requests in 15 minutes and 600 a day, far more than a few posts a week need. There is no idempotency key.

## Decision

### A port for scheduling

- `PostScheduler`: `schedule({ draftId, channel, text, publishAt })` returns the scheduler's name and its post id. Each scheduler says which content channels it handles.
- Adapters, picked by `POST_SCHEDULER`:
  - `log` (the default): writes the post to the service log and handles LinkedIn, so the whole flow runs without an account.
  - `buffer`: `createPost` with `mode: customScheduled`, `schedulingType: automatic` and `dueAt`, for the Buffer channel in `BUFFER_LINKEDIN_CHANNEL_ID`. A channel with no Buffer id is not scheduled.
- Newsletter sections and emails are not scheduled. They stay approved in the table, ready for the newsletter.

### When and where

- Approving a LinkedIn draft schedules it, in the same `review-content-draft` run, after it is added to the knowledge base.
- Posting slots are weekdays at 09:00 in `TIME_ZONE`, one post per channel per slot. An approved post takes the first free slot at least an hour away, so two posts from one blog post go out on different days, and a post approved at 08:30 waits for the next day.
- The slot is reserved on the draft before Buffer is called. A unique index on channel and slot means two approvals at the same moment cannot take the same slot; the second moves to the next free one. A retried run keeps the slot it reserved.
- The Slack message shows when the post will go out, for example "Scheduled for LinkedIn on Tuesday 8 December at 09:00".

### Steps

`reserve-slot`, `schedule-post` and `record-scheduled-post` are separate steps. Each step's result is kept in the run log, so a failure while recording does not call Buffer a second time.

### Failures

- 401, or a `MutationError` such as an invalid channel or a plan limit: permanent, with Buffer's message.
- 429, a rate-limit error, a 5xx, or Buffer not reachable: transient, so the step is tried again.
- No answer within the timeout: permanent. Buffer may have created the post, and without an idempotency key a retry could post it twice. The message says to check the Buffer queue before resending.

### The publish trigger in n8n

- The website calls an n8n webhook, `blog-published`, when a post is published, with the post's id, title, address, HTML and optional topic. It signs the call the same way as its form submissions, with `FORM_SIGNING_SECRET` in `x-form-signature`, so n8n needs no new secret.
- The workflow checks the signature, turns the HTML into plain paragraphs, signs the result for the service and sends it to `POST /webhooks/repurpose-content`. The post id becomes the event id (`blog-post-<id>`), so a post saved twice is drafted once.
- It passes on the service's answer the same way as the lead workflow: 202 or 200, 422 for a post too short to draft from, 502 for anything else, and 503 when the service cannot be reached.
- `pnpm send-blog-post` plays the website for the sample posts.
- A webhook, not an RSS trigger: the website knows the moment a post is published, polling would add up to an hour's delay, and the demo needs no public feed.

## Consequences

- An approved LinkedIn draft is in the Buffer queue within seconds, and the Slack thread shows when it goes out.
- Posts approved outside the app (moved in Buffer, deleted there) are not tracked back. The table records what was scheduled, not what was published.
- A timeout to Buffer needs a person to check the queue. That is rarer and cheaper than a duplicate post on the company page.
- The Buffer API marks `assets` and `needsApproval` as required in its reference but leaves them out of its own example. The adapter sends both (`[]` and `false`), which fits either reading.
