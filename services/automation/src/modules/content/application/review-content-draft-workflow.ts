import { z } from "zod";
import type { Clock } from "../../../shared/clock.ts";
import type { KnowledgeBase } from "../../knowledge/application/knowledge-base.ts";
import { localDate } from "../../reporting/domain/report-week.ts";
import type { WorkflowDefinition } from "../../runs/application/workflow-definition.ts";
import { permanentFailure } from "../../runs/domain/step-failure.ts";
import type { TeamChat } from "../../team-chat/application/team-chat.ts";
import type { ContentChannel } from "../domain/channel-brief.ts";
import type { ReviewMessage } from "../domain/content-draft.ts";
import type { ContentDraftRepository } from "./content-draft-repository.ts";
import { draftMessageAfterReview, reviewContentDraftWorkflow } from "./review-messages.ts";

// Started by a button press or the edit form. Title and body are present only
// when the reviewer edited the draft.
export const reviewContentDraftInputSchema = z.object({
  draftId: z.string().min(1).max(200),
  decision: z.enum(["approved", "rejected"]),
  reviewedBy: z.string().trim().min(1).max(200),
  title: z.string().trim().min(1).max(300).optional(),
  body: z.string().trim().min(1).max(10_000).optional(),
});

export type ReviewContentDraftInput = z.infer<typeof reviewContentDraftInputSchema>;

export interface ReviewContentDraftDependencies {
  readonly drafts: ContentDraftRepository;
  readonly knowledge: Pick<KnowledgeBase, "add">;
  readonly teamChat: TeamChat;
  readonly clock: Clock;
  readonly timeZone: string;
}

// What the run needs from the stored draft, kept as the first step's output
// so a resent run works from the same text.
interface DraftToReview {
  readonly channel: ContentChannel;
  readonly topic: string | null;
  readonly title: string;
  readonly body: string;
  readonly edited: boolean;
  readonly reviewMessage: ReviewMessage | null;
}

export function createReviewContentDraftWorkflow(
  dependencies: ReviewContentDraftDependencies,
): WorkflowDefinition<ReviewContentDraftInput> {
  const { drafts, knowledge, teamChat, clock, timeZone } = dependencies;
  return {
    name: reviewContentDraftWorkflow,
    // Copying an approved piece into the shared folder and noting who approved it.
    minutesSavedPerRun: 2,
    parseInput: (input) => reviewContentDraftInputSchema.parse(input),
    async execute(input, steps) {
      const draft = await steps.run("check-draft", async (): Promise<DraftToReview | null> => {
        const stored = await drafts.find(input.draftId);
        if (stored === undefined) {
          throw permanentFailure(`No content draft with id ${input.draftId}`);
        }
        if (stored.status !== "awaiting") {
          return null;
        }
        const title = input.title ?? stored.title;
        const body = input.body ?? stored.body;
        return {
          channel: stored.channel,
          topic: stored.topic,
          title,
          body,
          edited: title !== stored.title || body !== stored.body,
          reviewMessage: stored.reviewMessage,
        };
      });
      if (draft === null) {
        return;
      }

      const reviewedAt = await steps.run("record-review", async () => {
        const at = clock.now();
        const outcome = await drafts.recordReview(input.draftId, {
          decision: input.decision,
          title: draft.title,
          body: draft.body,
          edited: draft.edited,
          reviewedBy: input.reviewedBy,
          reviewedAt: at,
        });
        return outcome === "recorded" ? at.toISOString() : null;
      });
      if (reviewedAt === null) {
        return;
      }

      // Approved pieces become examples for the next post, so the voice
      // follows what the team approves.
      if (input.decision === "approved") {
        await steps.run("add-to-knowledge", () =>
          knowledge.add([
            {
              id: input.draftId,
              kind: "approved_post",
              title: draft.title,
              body: draft.body,
              metadata: {
                channel: draft.channel,
                topic: draft.topic ?? "general",
                approvedOn: localDate(new Date(reviewedAt), timeZone),
              },
            },
          ]),
        );
      }

      const { reviewMessage } = draft;
      if (reviewMessage !== null) {
        await steps.run("update-message", () =>
          teamChat.update(
            { channel: reviewMessage.channel, messageId: reviewMessage.messageId },
            draftMessageAfterReview(reviewMessage.content, {
              decision: input.decision,
              reviewedBy: input.reviewedBy,
              edited: draft.edited,
              title: draft.title,
              body: draft.body,
            }),
          ),
        );
      }
    },
  };
}
