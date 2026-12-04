import type { KnowledgeDocument, KnowledgeKind } from "../domain/knowledge-document.ts";

export interface EmbeddedChunk {
  readonly content: string;
  readonly embedding: readonly number[];
}

export interface KnowledgeMatch {
  readonly document: KnowledgeDocument;
  // The document's closest chunk.
  readonly chunk: string;
  // Cosine distance: 0 is the same direction, 2 the opposite.
  readonly distance: number;
}

export interface KnowledgeSearch {
  readonly embeddingModel: string;
  readonly kinds: readonly KnowledgeKind[];
  readonly limit: number;
}

export interface KnowledgeRepository {
  // Replaces the document and every chunk it had, whatever model made them.
  save(
    document: KnowledgeDocument,
    embeddingModel: string,
    chunks: readonly EmbeddedChunk[],
    savedAt: Date,
  ): Promise<void>;
  // The closest documents, one match each, only among chunks the same model
  // embedded, closest first.
  search(embedding: readonly number[], search: KnowledgeSearch): Promise<KnowledgeMatch[]>;
}
