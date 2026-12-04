# Knowledge base

`approved-posts.json` holds past pieces Halden approved: LinkedIn posts, newsletter sections and emails, each with its channel, topic and approval date. Every person, place detail and figure in them is invented.

`pnpm knowledge:index` adds them to the knowledge base with the configured embedding model. The `knowledge-retrieval` evaluation in `fixtures/evaluations/` searches them with questions worded differently from the posts, to check that search finds posts by meaning and not only by shared words. Running it with `EMBEDDINGS=hashing`, which only matches shared words, shows how much the model adds.
