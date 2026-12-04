# Knowledge base

`approved-posts.json` holds past pieces Halden approved: LinkedIn posts, newsletter sections and emails, each with its channel, topic and approval date. Every person, place detail and figure in them is invented.

`support.json` holds what support replies draw on: Halden's policies (warranty, call-outs, complaints, deposits and refunds, start dates), answers to common questions, and replies the team sent before, each with the topic it answers. The policies and figures are invented too.

`pnpm knowledge:index` adds both files to the knowledge base with the configured embedding model. The `knowledge-retrieval` evaluation in `fixtures/evaluations/` searches the posts with questions worded differently from them, to check that search finds posts by meaning and not only by shared words. Running it with `EMBEDDINGS=hashing`, which only matches shared words, shows how much the model adds.
