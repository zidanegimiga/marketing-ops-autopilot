import type { EmbeddingConfiguration } from "../configuration/configuration-schema.ts";
import { createGeminiEmbedder } from "../modules/models/adapters/gemini/gemini-embedder.ts";
import { createHashingEmbedder } from "../modules/models/adapters/hashing/hashing-embedder.ts";
import { createOllamaEmbedder } from "../modules/models/adapters/ollama/ollama-embedder.ts";
import type { Embedder } from "../modules/models/application/embedder.ts";

export interface EmbedderDependencies {
  readonly fetch: typeof fetch;
}

type EmbedderFactories = {
  readonly [Adapter in EmbeddingConfiguration["adapter"]]: (
    configuration: Extract<EmbeddingConfiguration, { adapter: Adapter }>,
    dependencies: EmbedderDependencies,
  ) => Embedder;
};

// Adding a vendor means one adapter, one entry here and one EMBEDDINGS value.
const embedderFactories: EmbedderFactories = {
  ollama: (configuration, { fetch }) => createOllamaEmbedder(configuration, fetch),
  gemini: (configuration, { fetch }) => createGeminiEmbedder(configuration, fetch),
  hashing: () => createHashingEmbedder(),
};

export function createEmbedder(
  configuration: EmbeddingConfiguration,
  dependencies: EmbedderDependencies,
): Embedder {
  const factory = embedderFactories[configuration.adapter] as (
    configuration: EmbeddingConfiguration,
    dependencies: EmbedderDependencies,
  ) => Embedder;
  return factory(configuration, dependencies);
}
