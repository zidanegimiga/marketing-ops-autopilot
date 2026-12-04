import type {
  HandleInteraction,
  InteractionOutcome,
  TeamChatInteraction,
} from "./team-chat-interactions.ts";

// The button action ids and form ids one module's handler takes.
export interface InteractionIds {
  readonly actionIds: readonly string[];
  readonly formIds: readonly string[];
}

export interface InteractionHandler {
  readonly ids: InteractionIds;
  readonly handle: HandleInteraction;
}

const done: InteractionOutcome = { kind: "done" };

// Hands each interaction to the first handler that takes its id. Anything no
// handler takes, such as a link button, is answered as done.
export function createInteractionChain(handlers: readonly InteractionHandler[]): HandleInteraction {
  return async (interaction) => {
    const handler = handlers.find(({ ids }) => takes(ids, interaction));
    return handler === undefined ? done : handler.handle(interaction);
  };
}

function takes(ids: InteractionIds, interaction: TeamChatInteraction): boolean {
  return interaction.kind === "button"
    ? ids.actionIds.includes(interaction.actionId)
    : ids.formIds.includes(interaction.formId);
}
