// What the knowledge base holds: past approved posts for content drafting,
// and policies, FAQs and past replies for support replies.
export const knowledgeKinds = ["approved_post", "policy", "faq", "past_reply"] as const;

export type KnowledgeKind = (typeof knowledgeKinds)[number];

export interface KnowledgeDocument {
  // Stable, so indexing the same document again replaces it.
  readonly id: string;
  readonly kind: KnowledgeKind;
  readonly title: string;
  readonly body: string;
  // Kind-specific details, such as a post's channel and topic.
  readonly metadata: Readonly<Record<string, string>>;
}
