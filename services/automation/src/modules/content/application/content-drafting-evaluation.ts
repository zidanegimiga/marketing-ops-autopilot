import type { EvaluationDefinition } from "../../evaluations/application/evaluation-definition.ts";
import type { KnowledgeBase } from "../../knowledge/application/knowledge-base.ts";
import type { KnowledgeDocument } from "../../knowledge/domain/knowledge-document.ts";
import type { ChannelBrief } from "../domain/channel-brief.ts";
import { type ContentSource, contentSourceSchema } from "../domain/content-source.ts";
import type { DraftChannel } from "./draft-channel.ts";
import { createFindExamples } from "./find-examples.ts";

export interface ContentDraftingEvaluationDependencies {
  readonly knowledge: KnowledgeBase;
  readonly approvedPosts: readonly KnowledgeDocument[];
  readonly briefs: readonly ChannelBrief[];
  readonly draftChannel: DraftChannel;
}

// Measures the drafting on invented posts in
// fixtures/evaluations/content-drafting.json, with examples found as in the
// workflow. The approved posts are indexed once, before the first case.
export function createContentDraftingEvaluation({
  knowledge,
  approvedPosts,
  briefs,
  draftChannel,
}: ContentDraftingEvaluationDependencies): EvaluationDefinition<ContentSource> {
  const findExamples = createFindExamples(knowledge);
  let indexed: Promise<unknown> | undefined;
  return {
    name: "content-drafting",
    inputSchema: contentSourceSchema,
    async run(source) {
      indexed ??= knowledge.add(approvedPosts);
      await indexed;
      const examples = await findExamples(source);
      const channels = [];
      for (const brief of briefs) {
        channels.push(
          await draftChannel({ brief, source, examples: examples.byChannel[brief.channel] }),
        );
      }
      // "withheld" lists what a reviewer would not see, such as
      // "linkedin-2 email"; each channel's field holds its drafts' text.
      const output: Record<string, string> = {
        withheld: channels
          .flatMap(({ withheld }) => withheld)
          .map(({ channel, position }) => (position === null ? channel : `${channel}-${position}`))
          .join(" "),
      };
      for (const channel of channels) {
        output[channel.channel] = channel.pieces
          .map(({ title, body }) => `${title}\n${body}`)
          .join("\n\n");
      }
      return { output, attempts: Math.max(...channels.map(({ attempts }) => attempts), 1) };
    },
  };
}
