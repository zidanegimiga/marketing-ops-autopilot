import type { PostedMessage } from "./team-chat.ts";

// The person who pressed a button or sent a form, as the chat tool knows them.
export interface ChatUser {
  readonly chatUserId: string;
  readonly name: string;
}

// Something a person did in the chat tool, described without its markup.
export type TeamChatInteraction =
  | {
      readonly kind: "button";
      readonly actionId: string;
      readonly value: string;
      readonly user: ChatUser;
      // Lets the handler open a form for this person, for a few seconds.
      readonly trigger: string;
      readonly message: PostedMessage | null;
    }
  | {
      readonly kind: "form";
      readonly formId: string;
      readonly privateValue: string;
      readonly values: Readonly<Record<string, string>>;
      readonly user: ChatUser;
    };

// A form submission can be refused with a message per input, shown next to it.
export type InteractionOutcome =
  | { readonly kind: "done" }
  | { readonly kind: "form_errors"; readonly errors: Readonly<Record<string, string>> };

export type HandleInteraction = (interaction: TeamChatInteraction) => Promise<InteractionOutcome>;
