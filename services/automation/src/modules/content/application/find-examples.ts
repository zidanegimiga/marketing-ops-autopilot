import type { KnowledgeBase } from "../../knowledge/application/knowledge-base.ts";
import { type ContentChannel, contentChannels } from "../domain/channel-brief.ts";
import type { ContentSource } from "../domain/content-source.ts";

// A past approved piece shown to the model for voice and length.
export interface ContentExample {
  readonly id: string;
  readonly title: string;
  readonly body: string;
}

export interface ContentExamples {
  readonly byChannel: Readonly<Record<ContentChannel, readonly ContentExample[]>>;
  // The source's own topic, or else the closest example's.
  readonly topic: string | null;
}

export type FindExamples = (source: ContentSource) => Promise<ContentExamples>;

export interface FindExamplesOptions {
  readonly perChannel?: number;
  // Enough matches that every channel usually gets its examples.
  readonly searchLimit?: number;
}

// The start of a long post says what it is about; the rest adds little to
// the search.
const queryCharacters = 1500;

export function createFindExamples(
  knowledge: Pick<KnowledgeBase, "search">,
  { perChannel = 2, searchLimit = 12 }: FindExamplesOptions = {},
): FindExamples {
  return async (source) => {
    const matches = await knowledge.search(
      `${source.title}\n\n${source.body.slice(0, queryCharacters)}`,
      { kinds: ["approved_post"], limit: searchLimit },
    );
    const byChannel = Object.fromEntries(
      contentChannels.map((channel) => [
        channel,
        matches
          .filter(({ document }) => document.metadata.channel === channel)
          .slice(0, perChannel)
          .map(({ document }) => ({ id: document.id, title: document.title, body: document.body })),
      ]),
    ) as Record<ContentChannel, ContentExample[]>;
    return {
      byChannel,
      topic: source.topic ?? matches[0]?.document.metadata.topic ?? null,
    };
  };
}
