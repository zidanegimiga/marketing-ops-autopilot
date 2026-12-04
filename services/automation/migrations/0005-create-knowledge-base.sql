-- pgvector, installed once for the database. In public, so every schema's
-- search path finds the vector type and its distance operators.
create extension if not exists vector with schema public;

create table knowledge_documents (
  id text primary key,
  kind text not null,
  title text not null,
  body text not null,
  metadata jsonb not null default '{}',
  saved_at timestamptz not null
);

-- One row per chunk and embedding model. Search only compares chunks from the
-- model it was asked about, so vectors from two models are never mixed.
create table knowledge_chunks (
  document_id text not null references knowledge_documents (id) on delete cascade,
  embedding_model text not null,
  position integer not null,
  content text not null,
  embedding vector(768) not null,
  primary key (document_id, embedding_model, position)
);

create index knowledge_chunks_by_model on knowledge_chunks (embedding_model);
