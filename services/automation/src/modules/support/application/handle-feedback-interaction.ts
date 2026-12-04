import type { AcceptRun } from "../../runs/application/accept-run.ts";
import type { TeamChat } from "../../team-chat/application/team-chat.ts";
import type {
  HandleInteraction,
  InteractionOutcome,
} from "../../team-chat/application/team-chat-interactions.ts";
import {
  feedbackActionIds,
  feedbackReplyForm,
  feedbackReplyFormId,
  respondToFeedbackWorkflow,
  respondTriggerKey,
} from "./feedback-actions.ts";
import type { FeedbackRepository } from "./feedback-repository.ts";
import type { RespondToFeedbackInput } from "./respond-to-feedback-workflow.ts";

export interface FeedbackInteractionDependencies {
  readonly acceptRun: AcceptRun;
  readonly feedback: FeedbackRepository;
  readonly teamChat: TeamChat;
}

// The action and form ids this handler takes, for the interaction chain.
export const feedbackInteractionIds = {
  actionIds: Object.values(feedbackActionIds),
  formIds: [feedbackReplyFormId],
};

const done: InteractionOutcome = { kind: "done" };

// Turns the feedback alert's buttons and the reply form into response runs.
// Opening the form is the only work done while the chat tool waits.
export function createHandleFeedbackInteraction({
  acceptRun,
  feedback,
  teamChat,
}: FeedbackInteractionDependencies): HandleInteraction {
  return async (interaction) => {
    if (interaction.kind === "button") {
      const feedbackId = interaction.value;
      const respondedBy = interaction.user.name;
      switch (interaction.actionId) {
        case feedbackActionIds.send:
          await accept({ feedbackId, action: "send_email", respondedBy });
          return done;
        case feedbackActionIds.markReplied:
          await accept({ feedbackId, action: "mark_replied", respondedBy });
          return done;
        case feedbackActionIds.edit: {
          const record = await feedback.find(feedbackId);
          if (record !== undefined && record.response === null) {
            await teamChat.openForm(interaction.trigger, feedbackReplyForm(record));
          }
          return done;
        }
        default:
          return done;
      }
    }

    if (interaction.formId !== feedbackReplyFormId) {
      return done;
    }
    const subject = interaction.values.subject?.trim() ?? "";
    const body = interaction.values.body?.trim() ?? "";
    const errors = {
      ...(subject === "" ? { subject: "Give the email a subject" } : {}),
      ...(body === "" ? { body: "Write the reply before sending" } : {}),
    };
    if (Object.keys(errors).length > 0) {
      return { kind: "form_errors", errors };
    }
    await accept({
      feedbackId: interaction.privateValue,
      action: "send_email",
      respondedBy: interaction.user.name,
      subject,
      body,
    });
    return done;
  };

  async function accept(input: RespondToFeedbackInput) {
    await acceptRun({
      workflow: respondToFeedbackWorkflow,
      triggerKey: respondTriggerKey(input.feedbackId),
      input,
    });
  }
}
