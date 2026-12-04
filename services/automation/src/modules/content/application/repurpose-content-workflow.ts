import type { Clock } from "../../../shared/clock.ts";
import type { WorkflowDefinition } from "../../runs/application/workflow-definition.ts";
import type { TeamChat } from "../../team-chat/application/team-chat.ts";
import type { ChannelBrief } from "../domain/channel-brief.ts";
import { contentDraftId, type NewContentDraft } from "../domain/content-draft.ts";
import { type ContentSource, contentSourceSchema } from "../domain/content-source.ts";
import type { ContentDraftRepository } from "./content-draft-repository.ts";
import type { ChannelDrafts, DraftChannel } from "./draft-channel.ts";
import type { FindExamples } from "./find-examples.ts";
import { draftMessage, repurposeContentWorkflow, reviewRequestMessage } from "./review-messages.ts";

export interface RepurposeContentDependencies {
  readonly briefs: readonly ChannelBrief[];
  readonly findExamples: FindExamples;
  readonly draftChannel: DraftChannel;
  readonly drafts: ContentDraftRepository;
  readonly teamChat: TeamChat;
  readonly clock: Clock;
}

export function createRepurposeContentWorkflow(
  dependencies: RepurposeContentDependencies,
): WorkflowDefinition<ContentSource> {
  const { briefs, findExamples, draftChannel, drafts, teamChat, clock } = dependencies;
  return {
    name: repurposeContentWorkflow,
    // Writing four pieces from a post and matching them to past ones took
    // most of a morning.
    minutesSavedPerRun: 150,
    parseInput: (input) => contentSourceSchema.parse(input),
    async execute(source, steps) {
      const examples = await steps.run("find-examples", () => findExamples(source));

      // One step per channel, so a model that times out on one channel is
      // retried without drafting the others again.
      const channels: ChannelDrafts[] = [];
      for (const brief of briefs) {
        channels.push(
          await steps.run(`draft-${brief.channel}`, () =>
            draftChannel({ brief, source, examples: examples.byChannel[brief.channel] }),
          ),
        );
      }

      const saved = await steps.run("save-drafts", async () => {
        const createdAt = clock.now();
        const newDrafts: NewContentDraft[] = channels.flatMap((channel) =>
          channel.pieces.map((piece) => ({
            id: contentDraftId(steps.runId, piece.channel, piece.position),
            runId: steps.runId,
            sourceTitle: source.title,
            sourceUrl: source.url ?? null,
            topic: examples.topic,
            channel: piece.channel,
            position: piece.position,
            title: piece.title,
            body: piece.body,
            examples: examples.byChannel[piece.channel].map(({ id }) => id),
            createdAt,
          })),
        );
        await drafts.save(newDrafts);
        return newDrafts.map(({ id, channel, position, title, body }) => ({
          id,
          channel,
          position,
          title,
          body,
        }));
      });

      const thread = await steps.run("post-for-review", () =>
        teamChat.post(
          "marketing",
          reviewRequestMessage(
            source,
            examples.topic,
            saved.length,
            channels.flatMap((channel) => channel.withheld),
          ),
        ),
      );
      for (const draft of saved) {
        const message = draftMessage(draft);
        const posted = await steps.run(`post-${draft.channel}-${draft.position}`, () =>
          teamChat.reply(thread, message),
        );
        await steps.run(`remember-${draft.channel}-${draft.position}`, () =>
          drafts.recordReviewMessage(draft.id, { ...posted, content: message }),
        );
      }
    },
  };
}
