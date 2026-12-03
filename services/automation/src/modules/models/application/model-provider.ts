export type ChatRole = "system" | "user" | "assistant";

export interface ChatMessage {
  readonly role: ChatRole;
  readonly content: string;
}

export type JsonSchema = Readonly<Record<string, unknown>>;

export interface CompletionRequest {
  readonly messages: readonly ChatMessage[];
  // When present, the answer must be JSON that follows this schema.
  readonly responseSchema?: JsonSchema;
  readonly temperature: number;
}

export interface Completion {
  readonly text: string;
  readonly model: string;
  readonly inputTokens?: number;
  readonly outputTokens?: number;
}

// One port for every model vendor. Adapters translate this call and classify
// their errors as transient or permanent step failures.
export interface ModelProvider {
  readonly provider: string;
  readonly model: string;
  complete(request: CompletionRequest): Promise<Completion>;
}
