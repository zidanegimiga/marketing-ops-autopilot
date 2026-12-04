# 0023. Knowledge base and embeddings

Date: 2026-12-04
Status: Proposed

## Context

Halden publishes a blog post most weeks, and someone turns each one into LinkedIn posts, a newsletter section and a short email. The model can draft those, but drafts written from the post alone sound like any roofing company. What makes them Halden's is the voice of what the business has already approved: plain, local, practical, no hype. The next workflow should show the model a few past approved pieces on the same topic.

The support triage after it needs the same thing for policies, FAQs and past replies. So the store is a general knowledge base: documents, cut into chunks, each with an embedding, searched by meaning.

## Decision

### Shape of the work

Content repurposing is built in three parts:

1. The knowledge base, the embeddings port and its adapters, the invented past approved posts, a command that indexes them, and an evaluation of retrieval (this decision).
2. Drafting LinkedIn posts, a newsletter section and an email from a blog post, with retrieved examples, checks, and approval in Slack. Approved pieces go back into the knowledge base.
3. Scheduling approved pieces through Buffer, and the n8n trigger for a new blog post.

### Storage: pgvector in the same Postgres

- The `vector` extension in the Postgres the service already uses, rather than a separate vector database. A few thousand chunks is small; one database means one backup, one connection pool, and joins between documents and the runs that wrote them.
- The Compose file moves from `postgres:16-alpine` to `pgvector/pgvector:0.8.5-pg16`, the pgvector project's image: Postgres 16 with the extension built in. Same major version, so an existing data volume opens as it is. The new image uses glibc rather than Alpine's musl, which sorts text differently, so an existing volume needs `REINDEX DATABASE` once after the switch.
- Two tables. `knowledge_documents`: id, kind, title, body, metadata (JSON), saved at. `knowledge_chunks`: document, embedding model, position, text, and a `vector(768)`.
- Search compares the query with every chunk of the model and kinds asked for (an exact scan). For a few thousand chunks that takes milliseconds and never misses a match; an approximate index (HNSW) is worth adding past roughly a hundred thousand chunks.
- Every chunk records the model that embedded it, and search only compares vectors from the configured model. Switching models means indexing again, never comparing vectors from two models.
- 768 dimensions for every adapter: Nomic's native size, and one of the sizes Gemini recommends. An adapter that answers with another size fails with a clear message instead of storing it.
- No npm library for pgvector: vectors go to `pg` as text (`'[0.1,0.2,...]'::vector`) and come back the same way.

### Documents and chunks

- A document has a kind. This part adds `approved_post`; support triage will add policies, FAQs and past replies.
- Short pieces (posts, emails) are one chunk. Longer text is cut at paragraph breaks into chunks of up to about 1,200 characters, a long paragraph at sentence ends. Each chunk is embedded with the document's title in front, so a chunk from the middle of a post still carries its subject.
- Saving a document replaces it and all its chunks, so indexing again is safe and a changed post never keeps chunks of its old text.
- Search returns the best chunk per document, closest first, with the cosine distance, filtered by kind.

### Embeddings port and adapters

- An `Embedder` port in the models module: given texts and whether they are documents or a query, it answers one vector each. Adapters are strategies picked by `EMBEDDINGS`, like `MODEL_PROVIDER`:
  - `ollama` (default): `POST /api/embed` with `nomic-embed-text`. Nomic needs a task prefix (`search_document: `, `search_query: `); prefixes are kept per model family, so another Ollama model can be added with its own.
  - `gemini`: `batchEmbedContents` with `gemini-embedding-2` at 768 dimensions. That model takes its task in the text (`task: search result | query: ...` for queries, `title: ... | text: ...` for documents) instead of a task type field.
  - `hashing`: no model at all. Words and word pairs are hashed into 768 numbers. It only matches shared words, but it runs offline with nothing installed, gives the same vectors every time, and is what the tests use.
- Errors are classified like the model adapters: unreachable, timeouts, 429 and 5xx are transient; a missing model or a refused key is permanent and says what to do.

### Indexing and the evaluation

- `fixtures/knowledge/approved-posts.json` holds invented past pieces Halden approved: LinkedIn posts, newsletter sections and emails, each with a topic.
- `pnpm knowledge:index` embeds them with the configured adapter and saves them. Approved drafts from the next part will be added as they are approved.
- The `knowledge-retrieval` evaluation asks questions worded the way a customer or a blog post would put them rather than the way the post does ("our godown needs a new roof", "ice balls fell during the storm") and checks that the right post is in the top three. It runs against an in-memory index built from the fixture, so it needs no database. The same cases on the `hashing` adapter show what a model adds.

## Consequences

- `pnpm db:up` pulls a new image once; the existing database keeps its data after a reindex.
- Local embeddings need `ollama pull nomic-embed-text` (about 274 MB). The demo still runs offline with `EMBEDDINGS=hashing`, with weaker matches.
- Changing the embedding model means running the index command again, which replaces each document's chunks with the new model's. Until then, search with the new model finds nothing rather than comparing vectors from two models.
