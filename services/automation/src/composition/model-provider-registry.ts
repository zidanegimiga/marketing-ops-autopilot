import type { ModelConfiguration } from "../configuration/configuration-schema.ts";
import { createAnthropicModelProvider } from "../modules/models/adapters/anthropic/anthropic-model-provider.ts";
import { createGeminiModelProvider } from "../modules/models/adapters/gemini/gemini-model-provider.ts";
import { createGroqModelProvider } from "../modules/models/adapters/groq/groq-model-provider.ts";
import { createOllamaModelProvider } from "../modules/models/adapters/ollama/ollama-model-provider.ts";
import type { ModelProvider } from "../modules/models/application/model-provider.ts";

export interface ModelProviderDependencies {
  readonly fetch: typeof fetch;
}

type ModelAdapter = ModelConfiguration["adapter"];

type ModelProviderFactories = {
  readonly [Adapter in ModelAdapter]: (
    configuration: Extract<ModelConfiguration, { adapter: Adapter }>,
    dependencies: ModelProviderDependencies,
  ) => ModelProvider;
};

// Adding a vendor means one adapter, one entry here and one MODEL_PROVIDER value.
const modelProviderFactories: ModelProviderFactories = {
  ollama: (configuration, { fetch }) => createOllamaModelProvider(configuration, fetch),
  gemini: (configuration, { fetch }) => createGeminiModelProvider(configuration, fetch),
  groq: (configuration, { fetch }) => createGroqModelProvider(configuration, fetch),
  anthropic: (configuration, { fetch }) => createAnthropicModelProvider(configuration, fetch),
};

export function createModelProvider(
  configuration: ModelConfiguration,
  dependencies: ModelProviderDependencies,
): ModelProvider {
  // The mapped type above ties each adapter name to its own configuration;
  // TypeScript cannot follow that link through the lookup, hence the widening.
  const factory = modelProviderFactories[configuration.adapter] as (
    configuration: ModelConfiguration,
    dependencies: ModelProviderDependencies,
  ) => ModelProvider;
  return factory(configuration, dependencies);
}
