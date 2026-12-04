# Sample blog posts

Bodies for the `repurpose-content` webhook: a new post or transcript to turn into LinkedIn posts, a newsletter section and an email. The posts, the school and every detail in them are invented. With the service running and the knowledge base indexed:

```bash
pnpm send-webhook repurpose-content fixtures/blog-posts/sagging-ceiling-boards.json
```

| File | What it shows |
| --- | --- |
| `sagging-ceiling-boards.json` | A blog post with an address and a topic. |
| `roof-survey-before-buying.json` | A blog post with figures ("120 houses", "KES 200,000"). Drafts may repeat them; any other figure in digits is withheld. |
| `school-reroof-transcript.json` | A transcript with no address, so the drafts carry no link. |

Through n8n, as the website would send them when published: `pnpm send-blog-post fixtures/blog-posts/sagging-ceiling-boards.json`.

The `content-drafting` evaluation in `fixtures/evaluations/` drafts from the same three sources.
