# Sample feedback

Bodies for the `triage-feedback` webhook: reviews and support emails as n8n hands them to the service. The customers and everything they say are invented. With the service running and the knowledge base indexed:

```bash
pnpm send-webhook triage-feedback fixtures/feedback/leak-after-repair-review.json
```

| File | What it shows |
| --- | --- |
| `leak-after-repair-review.json` | A 2-star review with a name only, so there is nobody to look up in HubSpot. |
| `invoice-question-email.json` | A neutral email that still needs an answer, with an address to look up. |
| `water-coming-in-email.json` | An urgent email: water coming in now. |
| `praise-review.json` | A 5-star review, recorded for the weekly themes with no alert. |
