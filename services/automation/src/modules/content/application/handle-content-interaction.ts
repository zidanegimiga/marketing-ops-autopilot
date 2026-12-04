import type { AcceptRun } from "../../runs/application/accept-run.ts";
import type { TeamChat } from "../../team-chat/application/team-chat.ts";
import type {
  HandleInteraction,
  InteractionOutcome,
} from "../../team-chat/application/team-chat-interactions.ts";
import type { ContentDraftRepository } from "./content-draft-repository.ts";
import type { ReviewContentDraftInput } from "./review-content-draft-workflow.ts";
import {
  contentActionIds,
  editDraftForm,
  editDraftFormId,
  reviewContentDraftWorkflow,
  reviewTriggerKey,
} from "./review-messages.ts";

export interface ContentInteractionDependencies {
  readonly acceptRun: AcceptRun;
  readonly drafts: ContentDraftRepository;
  readonly teamChat: TeamChat;
}

// The action and form ids this handler takes, for the interaction chain.
export const contentInteractionIds = {
  actionIds: Object.values(contentActionIds),
  formIds: [editDraftFormId],
};

const done: InteractionOutcome = { kind: "done" };

// Turns the review buttons and the edit form into review runs. Opening the
// form is the only work done while the chat tool waits.
export function createHandleContentInteraction({
  acceptRun,
  drafts,
  teamChat,
}: ContentInteractionDependencies): HandleInteraction {
  return async (interaction) => {
    if (interaction.kind === "button") {
      const draftId = interaction.value;
      const reviewedBy = interaction.user.name;
      switch (interaction.actionId) {
        case contentActionIds.approve:
          await acceptReview({ draftId, decision: "approved", reviewedBy });
          return done;
        case contentActionIds.reject:
          await acceptReview({ draftId, decision: "rejected", reviewedBy });
          return done;
        case contentActionIds.edit: {
          const draft = await drafts.find(draftId);
          if (draft !== undefined && draft.status === "awaiting") {
            await teamChat.openForm(interaction.trigger, editDraftForm(draft));
          }
          return done;
        }
        default:
          return done;
      }
    }

    if (interaction.formId !== editDraftFormId) {
      return done;
    }
    const title = interaction.values.title?.trim() ?? "";
    const body = interaction.values.body?.trim() ?? "";
    const errors = {
      ...(title === "" ? { title: "Give it a title before approving" } : {}),
      ...(body === "" ? { body: "Write the text before approving" } : {}),
    };
    if (Object.keys(errors).length > 0) {
      return { kind: "form_errors", errors };
    }
    await acceptReview({
      draftId: interaction.privateValue,
      decision: "approved",
      reviewedBy: interaction.user.name,
      title,
      body,
    });
    return done;
  };

  async function acceptReview(input: ReviewContentDraftInput) {
    await acceptRun({
      workflow: reviewContentDraftWorkflow,
      triggerKey: reviewTriggerKey(input.draftId),
      input,
    });
  }
}
