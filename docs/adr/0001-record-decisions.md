# 0001. Record decisions

Date: 2026-12-03
Status: Proposed

## Context

The project touches many vendors, a model provider and several patterns. Choices made early will be questioned later, by me or by anyone reading the code.

## Decision

Keep short decision records in `docs/adr/`, numbered in order, one decision each. Each record has Context, Decision, Consequences and a status (Proposed, Accepted, Superseded). Every new library gets a record before it is added to a `package.json`.

## Consequences

- Reasons for a choice live next to the code.
- Adding a dependency costs a few minutes of writing, which is the point.
