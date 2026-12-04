import { z } from "zod";
import type { TeamChatInteraction } from "../../application/team-chat-interactions.ts";

const userSchema = z.object({
  id: z.string(),
  name: z.string().optional(),
  username: z.string().optional(),
});

const blockActionsSchema = z.object({
  type: z.literal("block_actions"),
  user: userSchema,
  trigger_id: z.string(),
  container: z.object({ channel_id: z.string(), message_ts: z.string() }).partial().optional(),
  actions: z.array(z.object({ action_id: z.string(), value: z.string().optional() })).min(1),
});

const viewSubmissionSchema = z.object({
  type: z.literal("view_submission"),
  user: userSchema,
  view: z.object({
    callback_id: z.string(),
    private_metadata: z.string().default(""),
    state: z.object({
      values: z.record(
        z.string(),
        z.record(z.string(), z.object({ value: z.string().nullable().optional() })),
      ),
    }),
  }),
});

// Reads the JSON Slack sends in the "payload" form field. Answers undefined
// for kinds of interaction the service does not use, such as a closed form.
export function readSlackInteraction(payload: unknown): TeamChatInteraction | undefined {
  const actions = blockActionsSchema.safeParse(payload);
  if (actions.success) {
    const { user, trigger_id, container } = actions.data;
    // Slack sends one action per press.
    const [action] = actions.data.actions;
    if (action === undefined) {
      return undefined;
    }
    return {
      kind: "button",
      actionId: action.action_id,
      value: action.value ?? "",
      user: toChatUser(user),
      trigger: trigger_id,
      message:
        container?.channel_id === undefined || container.message_ts === undefined
          ? null
          : { channel: container.channel_id, messageId: container.message_ts },
    };
  }
  const submission = viewSubmissionSchema.safeParse(payload);
  if (submission.success) {
    const { user, view } = submission.data;
    // Each input sits in a block named after it, holding one element.
    const values = Object.fromEntries(
      Object.entries(view.state.values).map(([inputId, elements]) => [
        inputId,
        Object.values(elements)[0]?.value ?? "",
      ]),
    );
    return {
      kind: "form",
      formId: view.callback_id,
      privateValue: view.private_metadata,
      values,
      user: toChatUser(user),
    };
  }
  return undefined;
}

function toChatUser(user: z.output<typeof userSchema>) {
  return { chatUserId: user.id, name: user.name ?? user.username ?? user.id };
}
