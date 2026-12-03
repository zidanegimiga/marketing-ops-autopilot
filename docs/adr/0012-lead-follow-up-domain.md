# 0012. Lead follow-up domain

Date: 2026-12-03
Status: Proposed

## Context

Lead follow-up is the first real workflow. A lead arrives as a form submission: a free-text message plus whatever fields the form had. Before HubSpot and Slack are involved, the service has to turn that into a lead a rep can act on: who sent it, how to reach them, where the job is, what it is worth, and who should call back.

## Decision

### Steps

The `lead-follow-up` workflow runs four steps, each recorded in the run log:

1. `read-enquiry`: the model reads the message (decision 0011) into name, email, phone, area, service, property type and urgency.
2. `enrich`: plain code tidies and checks the lead. No model call.
3. `score`: a scoring strategy gives points, a grade and the reasons.
4. `route`: a routing strategy picks the rep.

Fields typed into the form win over what the model read from the message, since the sender entered them on purpose.

### Enrichment is a chain of responsibility

Each handler receives the lead and the next handler. It can change the lead and pass it on, or stop the chain by rejecting it. The order is fixed in one list:

1. Screen out test submissions.
2. Normalise the phone number to `+254` form and the email to lower case. Values that cannot be read are dropped and flagged.
3. Reject leads with no way to reply.
4. Resolve the area to a service zone.

Area resolution is a chain of its own: exact name, then known alias, then a known name inside a longer address, then the list of places outside the service area. The first that answers wins. Adding a rule is a new handler, not another branch in one function.

### Scoring and routing are strategies

- Scoring: `weighted` adds points for service value, urgency, contact details, property type and the service zone. `urgent-first` grades every urgent, reachable lead hot and otherwise defers to `weighted`. Grades are hot, warm and cold.
- Routing: `territory` sends commercial leads to the commercial rep and residential leads by zone; anything without a zone goes to the sales lead. `single-rep` sends everything to the sales lead, for a team of one.
- Chosen by `LEAD_SCORING` and `LEAD_ROUTING`, defaulting to `weighted` and `territory`. Each name maps to a factory in a registry, the same shape as the run store and model registries.

### Business data

The service areas and the sales team are plain typed data for Halden, kept in the leads module's `static` adapter and passed into the domain functions. The domain never imports them directly, so a second business would be a second data file.

## Consequences

- From this slice on, a signed webhook to `/webhooks/lead-follow-up` produces a real run with four visible steps, without any vendor account.
- Every step's output is stored, so a resend after a later failure does not call the model again.
- Changing the scoring weights or the zone map changes code, reviewed and tested like any other change.
