# Website form submissions

Fields as the website's form plugin posts them to n8n. `pnpm send-form` adds a submission id, signs them with `FORM_SIGNING_SECRET` and sends them to the n8n lead form webhook.

```bash
pnpm send-form fixtures/website-form/storm-south-b.json
```

| File | What it shows |
| --- | --- |
| `storm-south-b.json` | A storm damage enquiry from the website, with a blank email field that n8n drops. |
| `google-ads-industrial-area.json` | A commercial enquiry from a Google Ads landing page; `utm_source` makes it a `google_ads` lead. |
