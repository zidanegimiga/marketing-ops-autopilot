# Sample leads

Bodies for the `lead-follow-up` webhook, in the shape the website form sends through n8n. With the service running:

```bash
pnpm send-webhook lead-follow-up fixtures/leads/storm-south-b.json
```

| File | What it shows |
| --- | --- |
| `storm-south-b.json` | Message only. The model reads every field; urgent storm damage, routed to the south territory. |
| `commercial-industrial-area.json` | Form fields filled in. Commercial property, routed to the commercial rep. |
| `gutters-runda.json` | Email only, no phone. Routed to the north territory. |
| `test-submission.json` | Rejected during enrichment as a test submission. |
