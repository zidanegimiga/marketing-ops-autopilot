import type { AcceptRun } from "../../runs/application/accept-run.ts";
import type { TeamChat } from "../../team-chat/application/team-chat.ts";
import type {
  HandleInteraction,
  InteractionOutcome,
} from "../../team-chat/application/team-chat-interactions.ts";
import type { LeadReplyRepository } from "./lead-reply-repository.ts";
import {
  editReplyForm,
  editReplyFormId,
  replyActionIds,
  sendLeadReplyWorkflow,
  sendTriggerKey,
} from "./reply-actions.ts";

export interface ReplyInteractionDependencies {
  readonly acceptRun: AcceptRun;
  readonly repository: LeadReplyRepository;
  readonly teamChat: TeamChat;
}

// The action and form ids this handler takes, for the interaction chain.
export const replyInteractionIds = {
  actionIds: Object.values(replyActionIds),
  formIds: [editReplyFormId],
};

const done: InteractionOutcome = { kind: "done" };

// Turns reply buttons and the edit form into runs. Opening the form is the
// only work done while the chat tool waits, because its trigger expires in
// three seconds. Anything else pressed, such as a link button, is ignored.
export function createHandleReplyInteraction({
  acceptRun,
  repository,
  teamChat,
}: ReplyInteractionDependencies): HandleInteraction {
  return async (interaction) => {
    if (interaction.kind === "button") {
      const replyId = interaction.value;
      switch (interaction.actionId) {
        case replyActionIds.send:
        case replyActionIds.markSent:
          await acceptSend({ replyId, sentBy: interaction.user.name });
          return done;
        case replyActionIds.edit: {
          const reply = await repository.find(replyId);
          if (reply !== undefined && reply.status === "awaiting") {
            await teamChat.openForm(interaction.trigger, editReplyForm(reply));
          }
          return done;
        }
        default:
          return done;
      }
    }

    if (interaction.formId !== editReplyFormId) {
      return done;
    }
    const subject = interaction.values.subject?.trim() ?? "";
    const body = interaction.values.body?.trim() ?? "";
    if (body === "") {
      return { kind: "form_errors", errors: { body: "Write the message before sending" } };
    }
    await acceptSend({
      replyId: interaction.privateValue,
      sentBy: interaction.user.name,
      body,
      ...(subject === "" ? {} : { subject }),
    });
    return done;
  };

  async function acceptSend(input: {
    replyId: string;
    sentBy: string;
    subject?: string;
    body?: string;
  }) {
    await acceptRun({
      workflow: sendLeadReplyWorkflow,
      triggerKey: sendTriggerKey(input.replyId),
      input,
    });
  }
}
