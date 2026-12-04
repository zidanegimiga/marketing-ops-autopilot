# 0024. Content drafting and review

Date: 2026-12-04
Status: Proposed

## Context

Halden publishes a blog post most weeks. Turning it into LinkedIn posts, a newsletter section and an email takes the marketing lead most of a morning, and the result drifts from the voice of what was approved before. Decision 0023 added a knowledge base of past approved pieces. This part drafts the pieces from a new post, with past pieces as examples, and puts them in front of the team in Slack for approval. Scheduling approved pieces through Buffer, and the n8n trigger for a new post, come next.

## Decision

### The workflow

- `repurpose-content`, started like every other workflow: a signed `POST /webhooks/repurpose-content` with the post, and the event id as the trigger key, so the same post sent twice drafts once.
- Input: the source's kind (`blog_post` or `transcript`), title, body (up to 30,000 characters), and optionally its address and topic.
- Steps:
  1. `find-examples`: search the knowledge base for approved posts close to the source (its title and the start of its body), and keep the two closest for each channel.
  2. `draft-linkedin`, `draft-newsletter`, `draft-email`: one model call per channel, each with that channel's examples. One call per channel keeps the prompt small enough for a local 7B model, and a failed channel is retried on its own.
  3. `save-drafts`, then `post-for-review`: one message in the marketing channel naming the source and anything withheld, then each draft in its thread with **Approve**, **Edit** and **Reject**.
- The topic is the one given with the source, or else the topic of the closest example, so approved pieces are filed under a topic either way.

### Channels are strategies

Each channel is a brief: how many pieces, what the model is told, the length range and which checks apply. Adding a channel means adding a brief, not changing the workflow.

| Channel | Pieces | Title | Length | Notes |
| --- | --- | --- | --- | --- |
| LinkedIn | 2, from different angles | A short internal label | 40 to 180 words | Up to three hashtags, at the end |
| Newsletter | 1 | The section heading, up to 80 characters | 60 to 180 words | No hashtags |
| Email | 1 | The subject, up to 70 characters | 60 to 160 words | Signed "The Halden team" in code, not by the model |

The upper limits keep drafts near the past approved pieces, which run from about 90 to 140 words. The lower ones are loose on purpose: a short draft costs the reviewer nothing, where hype or an invented figure does.

Every brief gets the same voice rules: plain, local and practical; no hype, no exclamation marks, no emojis, no long dashes; nothing that is not in the source.

### Checks

Small models drift, so every draft is checked in code before anyone sees it. Each check is a rule that returns problems, run in a list, so a rule can be added without touching the others:

- Length within the brief's range, and the title within its limit.
- Every figure in the draft appears in the source. A price, a percentage or a count the post never gave is the most damaging thing a draft can invent.
- Any web address is the source's own, whether it is written with `https://`, with `www.` or bare with a path.
- No placeholders such as `[name]` or `{{link}}`.
- No emojis, exclamation marks or long dashes, and none of a short list of hype phrases ("game changer", "best in Nairobi", "unbeatable").
- Hashtags only where the brief allows them, and no more than it allows.

A channel whose drafts have problems is asked once more, with the problems listed. Drafts still failing after that are withheld, and the review message says which and why; the other drafts are still posted. A model that cannot be reached fails the step so it is tried again; an answer that is not usable JSON twice withholds that channel.

### Stored drafts

- A `content_drafts` table: the run, the source's title, address and topic, the channel, position, title and body, the examples used, the review message, and the review. The id is the run id with the channel and position (`<run id>-linkedin-1`), so a retried step writes the same rows.
- Statuses: `awaiting`, then `approved` or `rejected`. Recording a review is a conditional update, like marking a reply sent, so two decisions on one draft can never both count.

### Review in Slack

- Each button press becomes a `review-content-draft` run with the trigger key `review:<draft id>`. The first decision wins: a second press, or Reject after Approve, finds the first run.
- **Edit** opens a form with the title and body filled in. Submitting it approves the edited text. Edits are the reviewer's own words, so they are not checked.
- The run records the review, adds an approved draft to the knowledge base as an `approved_post` (id, channel, topic and the day it was approved), and updates the draft's message: the buttons are replaced by who approved or rejected it, and the edited text when it was edited.
- Approved drafts join the examples for the next post, so the voice follows what the team approves rather than what the model wrote.
- Two workflows now handle buttons and forms, so the Slack route hands each interaction along a chain of handlers. Each module's handler takes only its own action and form ids; the reply handler moves into the chain unchanged.

### The evaluation

`content-drafting` runs the drafting on invented blog posts in `fixtures/evaluations/content-drafting.json`, with examples from an in-memory index of the approved posts, and checks that nothing is withheld and that each piece names the post's subject. It measures the model and the briefs together, which is what a reviewer sees.

## Consequences

- A new post becomes four drafts in Slack in about a minute with a local model, each checked before anyone reads it.
- Withheld drafts are visible in the review message, so a weak model shows up as missing drafts rather than bad ones.
- The figures check is strict: a draft that rounds "2,400 square metres" to "over two thousand" passes, but one that writes "2,500" is withheld.
- It cannot tell a figure used for the wrong thing. A small model once wrote that a survey "costs about KES 200,000", where the post gave that figure as the cost of the repairs a survey finds. The figure is in the source, so the draft passes; the reviewer is the check for that.
- Nothing is published yet. Approved drafts wait in the table until scheduling is added.
