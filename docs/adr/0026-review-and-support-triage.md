# 0026. Review and support triage

Date: 2026-12-04
Status: Proposed

## Context

Halden gets Google reviews, Facebook reviews and support emails. Unhappy customers wait longest: someone has to notice the review, look the customer up in HubSpot, find the warranty terms and write something careful. The plan asks for each item to be classified, for negative ones to reach Slack with the customer's history and a drafted reply that cites where its facts come from, and for the themes to feed the weekly report. The measure is the time to first response on negative items.

This is built in parts: the classification and the cited reply, the triage workflow with HubSpot and Slack, replying from Slack, the report, and the n8n intake.

## Decision

### What comes in

`triage-feedback`, started like every other workflow by a signed webhook. Input:

- `kind`: `review` or `support_email`.
- `source`: `google`, `facebook` or `email`.
- The customer's name, email and phone, each optional.
- `rating` from 1 to 5, for reviews.
- `subject`, for emails, and `text` (up to 5,000 characters).
- `receivedAt`, and an optional `reference` such as the review's address.

n8n uses the review id or the email's message id as the event id, so the same item twice is triaged once. How n8n gets them is under "Intake in n8n".

### Classification

One model call returns the sentiment (`negative`, `neutral`, `positive`), one topic from a fixed list, whether it is urgent, and a one-sentence summary for Slack.

- Topics: `leak_after_work`, `workmanship`, `delay`, `communication`, `pricing`, `warranty`, `property_damage`, `staff_conduct`, `praise`, `new_enquiry` and `other`. A fixed list keeps the weekly themes countable.
- Urgent means water coming in now, something unsafe, or a threat to go public or legal. Urgent items are always treated as negative.
- The star rating is checked after the model, as a list of rules: 1 or 2 stars is negative whatever the text says, and 5 stars cannot be negative unless the text is urgent. A model that misreads sarcasm or politeness is corrected by the number the customer chose.

### Sources

The knowledge base gains three kinds next to `approved_post`:

- `policy`: warranty, call-outs, complaints, refunds and payments.
- `faq`: common questions and their answers.
- `past_reply`: replies the team sent before, with the topic they answered.

They live in `fixtures/knowledge/support.json` and are indexed by `pnpm knowledge:index` with the approved posts. The triage searches them with the customer's text and gives the drafting the four closest.

### The drafted reply

- One model call with the item, its classification and the numbered sources. It answers with the reply and the numbers of the sources it relied on.
- For an email the reply is the email body. For a review it is the public answer, which must not name the customer's address, phone or job details.
- Checked in code, as a list of rules like the content drafts: 40 to 160 words; every cited number is one that was offered; every figure in the reply appears in a cited source or in the customer's own text; no placeholders, exclamation marks, emojis, long dashes or hype; no admission of fault or promise of money ("refund", "compensate", "we will pay") unless a cited policy uses that word.
- A reply with problems is asked for once more with the problems listed. If it still fails, the item goes to Slack without a draft and the message says why, so a person writes it from scratch.
- Slack shows the sources by title under the draft, so the reviewer sees which policy a promise came from.

### The triage workflow

Steps: `classify`, then for items that need a person `find-sources`, `draft-reply`, `find-customer` (only when there is an email or phone), `save-feedback`, `post-alert` and `remember-alert`.

- An item needs a person when it is negative, or when it is a support email that is not praise: a neutral question about an invoice still needs an answer.
- Everything else, mostly praise, is only saved with its classification, for the weekly themes. No reply is drafted for it.
- The alert goes to the support channel (`SLACK_SUPPORT_CHANNEL`, or the leads channel when it is not set). It shows the summary, the customer's words, why the rating rules changed the reading if they did, the HubSpot history, and the drafted reply with its sources by title, or the problems that withheld it. Urgent items say so in the headline.
- Items are stored in `feedback_items` with the run id as their id, so a retried step writes the same row, and the alert is kept with the item so it can be updated when someone replies.

### Customer history

The CRM port gets `findCustomer`, which matches by email, then phone, and returns the contact's link and their deals with stage, amount and close date. HubSpot reads them through the contact's deal associations. Reviews usually come with a name only; names are not matched, since two customers often share one, and the Slack message says no match was found.

### Replying from Slack

- The alert carries the buttons that fit the item:
  - An email with a drafted reply: **Send**, **Edit** and **Mark as replied**.
  - An email whose reply was withheld or not drafted: **Write reply** (the same form, empty) and **Mark as replied**.
  - A review, or an email with no address: **Mark as replied** only. Reviews are answered on Google or Facebook, where the service cannot post for the team.
- Each press becomes a `respond-to-feedback` run with the trigger key `respond:<feedback id>`, so the first response wins, as with content reviews.
- **Edit** opens a form with the subject (`Re:` and the customer's subject) and the drafted text. What the person submits is sent as written; it is their own words, so the reply checks do not run on it.
- Steps: `check-feedback`, `send-email` (emails only, through the email sender port already used for lead replies), `record-response`, then `update-alert`, which replaces the buttons with who answered, how, and how long after the item arrived, and the edited text when it was edited.
- The response is recorded on `feedback_items` with a conditional update, so only the first one counts. The time to first response is the gap between `receivedAt` and the recorded time, rounded to the minute.

### In the weekly report

- The Monday report ends with a "Customer feedback" section: how many reviews and support emails arrived, how many were negative or urgent, and last week's counts beside them.
- Then the median time to first response on negative items, with how many have been answered, and last week's median. The median rather than the mean, so one item left over a long weekend does not hide an otherwise quick week. Items not answered yet are counted as unanswered, not left out silently.
- Then a table of themes: each topic this week and last week, and how many this week were negative, busiest first.
- An item belongs to the week of its arrival date in `TIME_ZONE`, like the marketing figures. Both weeks are read when the report runs, so an item from last week answered since then counts as answered.
- The reporting module reads feedback through its own port, `FeedbackSource`, with an adapter in the support module over the feedback store. The report does not depend on how feedback is stored.
- The feedback figures are not part of the report table, so they are not in the written summary, the stored report or the sheet. They are counts, not channel metrics, and the model is not asked to comment on them.

### Intake in n8n

Two workflows, one per source, so each is set up and published on its own:

- **Support inbox**: n8n's Email Trigger (IMAP) on the support mailbox, marking each email as read once fetched. A Code node takes the customer's own words (the quoted earlier message below "On ... wrote:" and quoted lines are left out, and HTML is turned into text when there is no plain part), the sender's name and address, the subject and the date. Automatic mail, marked by an `Auto-Submitted` header other than `no`, is skipped, so out-of-office replies and bounces are not triaged. The event id is `email-` and a SHA-256 of the message id.
- **Google reviews**: every 15 minutes, the Google Business Profile API's reviews list for the location in `GOOGLE_BUSINESS_LOCATION`, newest first, 50 at most. Reviews written in the last three days are sent every time; the event id is `google-review-` and a SHA-256 of the review id, so the service triages each once and answers the repeats as already received. That needs no state in n8n, and a gap of up to three days (n8n or the service down over a weekend) loses nothing. A star rating with no words is sent as "Rated 1 star with no written review." so it still counts in the themes. An anonymous reviewer's name is left out.
- Both sign each item for the service like the other workflows and send it to `POST /webhooks/triage-feedback`, tried three times five seconds apart. A refusal fails the n8n execution, where it shows in n8n's list of executions.
- The mailbox and the Google account are n8n credentials, named in the workflow files but kept only in n8n. `pnpm n8n:import` publishes the workflows that need no credentials and leaves these two for the owner to publish after adding them.
- Facebook is not read. Its Graph API documents page recommendations as deprecated from version 22, so there is no supported way to fetch them. A Facebook review can still be sent with `source: "facebook"` through the same webhook.
- Hashes rather than the ids themselves, because the service's event ids allow only letters, digits and `._:-` up to 200 characters, and message ids do not keep to that (Google does not promise what its review ids contain).

### The evaluation

`feedback-triage` runs classification on invented reviews and emails in `fixtures/evaluations/feedback-triage.json` and checks the sentiment, the topic and the urgency. `support-reply` drafts replies for some of them with sources from an in-memory index and checks that nothing is withheld and that each reply cites the source a person would use.

## Consequences

- The rating rules mean a sarcastic five-star review is read as the customer meant the stars, not the words. That is the right side to err on for a public page.
- Reviews with a name only never show HubSpot history. A person can still search HubSpot by hand from the message.
- Replies cannot promise money unless a policy covers it. Some good replies will be withheld for that; the reviewer writes those.
- Marking a review as replied takes the person's word for it. The time recorded is when they pressed the button, which may be later than when they actually answered.
- An item that arrives late on Sunday is usually unanswered when the report runs at 07:00 on Monday. The answered count shows it, and the next week's report shows the item as answered in its "last week" figures.
- The feedback figures are only in the Slack message. A week reported again shows the feedback as it stands then.
- Facebook reviews do not come in on their own. Someone has to send them, or answer them on Facebook without the triage.
- An edited Google review is not triaged again: its review id is the same.
- An email that fails all three tries is already marked as read. It shows as a failed execution in n8n, and the fix is to resend that execution or mark the email unread.
- The topic list will need changing as real feedback arrives; changing it changes how past weeks compare in the report.
