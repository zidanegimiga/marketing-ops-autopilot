import type { KnowledgeBase } from "../../knowledge/application/knowledge-base.ts";
import type { KnowledgeKind } from "../../knowledge/domain/knowledge-document.ts";
import type { FeedbackItem } from "../domain/feedback.ts";

// A policy, FAQ or past reply offered to the drafting, numbered so the
// reply can name the ones it used.
export interface SupportSource {
  readonly number: number;
  readonly id: string;
  readonly kind: KnowledgeKind;
  readonly title: string;
  readonly body: string;
}

export type FindSupportSources = (item: FeedbackItem) => Promise<SupportSource[]>;

const supportKinds: readonly KnowledgeKind[] = ["policy", "faq", "past_reply"];

// The closest policies, FAQs and past replies to what the customer wrote.
export function createFindSupportSources(
  knowledge: Pick<KnowledgeBase, "search">,
  { limit = 4 }: { readonly limit?: number } = {},
): FindSupportSources {
  return async (item) => {
    const query = [item.subject, item.text.slice(0, 1500)].filter(Boolean).join("\n");
    const matches = await knowledge.search(query, { kinds: supportKinds, limit });
    return matches.map(({ document }, index) => ({
      number: index + 1,
      id: document.id,
      kind: document.kind,
      title: document.title,
      body: document.body,
    }));
  };
}
