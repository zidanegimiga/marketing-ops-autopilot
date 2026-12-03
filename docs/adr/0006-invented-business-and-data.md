# 0006. Invented business and data

Date: 2026-12-03
Status: Proposed

## Context

The demo needs believable data without using any real company or person.

## Decision

- The business is Halden Roofing & Exteriors, an invented roofing and gutter company in Nairobi, Kenya.
- Sales team: Njeri Wambugu (residential, west and north), Collins Odhiambo (residential, east and south), Halima Abdi (sales lead, commercial work and anything outside a territory).
- Leads, reviews, support emails, ad exports and blog posts in `fixtures/` are written for this project. Email addresses use reserved domains such as `example.com` or invented domains that do not resolve. Phone numbers follow the Kenyan mobile format with `000` as the middle block, for example `0712 000 431`.
- Ad and analytics exports copy the column shape of the real platforms, never real figures.

## Consequences

- Lead follow-up is the headline workflow, since the business lives on inbound leads.
- The weekly report covers one business, with lead source as the main breakdown.
