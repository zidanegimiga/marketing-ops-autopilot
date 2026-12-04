import type { Pool } from "pg";
import type {
  KnowledgeMatch,
  KnowledgeRepository,
} from "../../application/knowledge-repository.ts";
import type { KnowledgeDocument, KnowledgeKind } from "../../domain/knowledge-document.ts";

interface MatchRecord {
  id: string;
  kind: KnowledgeKind;
  title: string;
  body: string;
  metadata: Record<string, string>;
  content: string;
  distance: number;
}

export function createPostgresKnowledgeRepository(pool: Pool): KnowledgeRepository {
  return {
    async save(document, embeddingModel, chunks, savedAt) {
      const client = await pool.connect();
      try {
        await client.query("begin");
        // Deleting the document removes its chunks with it.
        await client.query("delete from knowledge_documents where id = $1", [document.id]);
        await client.query(
          `insert into knowledge_documents (id, kind, title, body, metadata, saved_at)
           values ($1, $2, $3, $4, $5, $6)`,
          [
            document.id,
            document.kind,
            document.title,
            document.body,
            JSON.stringify(document.metadata),
            savedAt,
          ],
        );
        await client.query(
          `insert into knowledge_chunks (document_id, embedding_model, position, content, embedding)
           select $1, $2, position, content, embedding::vector
           from unnest($3::integer[], $4::text[], $5::text[]) as chunk (position, content, embedding)`,
          [
            document.id,
            embeddingModel,
            chunks.map((_chunk, index) => index),
            chunks.map((chunk) => chunk.content),
            chunks.map((chunk) => toVectorText(chunk.embedding)),
          ],
        );
        await client.query("commit");
      } catch (error) {
        await client.query("rollback");
        throw error;
      } finally {
        client.release();
      }
    },

    async search(embedding, { embeddingModel, kinds, limit }) {
      // An exact scan: every chunk of the model is compared, and each
      // document keeps its closest chunk.
      const result = await pool.query<MatchRecord>(
        `with ranked as (
           select c.document_id, c.content, c.embedding <=> $1::vector as distance,
             row_number() over (partition by c.document_id order by c.embedding <=> $1::vector)
               as rank
           from knowledge_chunks c
           join knowledge_documents d on d.id = c.document_id
           where c.embedding_model = $2 and d.kind = any($3::text[])
         )
         select d.id, d.kind, d.title, d.body, d.metadata, r.content, r.distance
         from ranked r join knowledge_documents d on d.id = r.document_id
         where r.rank = 1
         order by r.distance, d.id
         limit $4`,
        [toVectorText(embedding), embeddingModel, kinds, limit],
      );
      return result.rows.map(toMatch);
    },
  };
}

// pgvector reads and writes vectors as text such as "[0.1,0.2]".
function toVectorText(embedding: readonly number[]): string {
  return `[${embedding.join(",")}]`;
}

function toMatch(record: MatchRecord): KnowledgeMatch {
  const document: KnowledgeDocument = {
    id: record.id,
    kind: record.kind,
    title: record.title,
    body: record.body,
    metadata: record.metadata,
  };
  return { document, chunk: record.content, distance: record.distance };
}
