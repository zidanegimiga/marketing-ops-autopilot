// Where a message goes, by purpose. Each adapter maps these to its own
// channels in configuration.
export const teamChatDestinations = ["leads", "marketing", "support"] as const;

export type TeamChatDestination = (typeof teamChatDestinations)[number];

export interface TeamMessageField {
  readonly label: string;
  readonly value: string;
}

export interface TeamMessageSection {
  readonly title?: string;
  readonly text: string;
  // Shown as a quote: text written by someone else, or a draft.
  readonly quoted?: boolean;
  // Shown in a fixed-width font with its spacing kept, such as a small table.
  readonly preformatted?: boolean;
}

export interface TeamMessageLink {
  readonly label: string;
  readonly url: string;
}

// A person on the team, mentioned so the chat tool notifies them. Adapters map
// the id to their own user ids and fall back to the name.
export interface TeamMember {
  readonly id: string;
  readonly name: string;
}

// A button that comes back to the service with its action id and value, or a
// link that opens elsewhere.
export type TeamMessageAction =
  | {
      readonly kind: "button";
      readonly actionId: string;
      readonly label: string;
      readonly value: string;
      readonly style?: "primary" | "danger";
    }
  | { readonly kind: "link"; readonly label: string; readonly url: string };

// A message described by its parts, so workflows never build vendor markup.
export interface TeamMessage {
  // For notifications and clients that cannot show the rest.
  readonly summary: string;
  readonly headline: string;
  readonly fields: readonly TeamMessageField[];
  readonly sections: readonly TeamMessageSection[];
  readonly links: readonly TeamMessageLink[];
  readonly mentions?: readonly TeamMember[];
  readonly actions?: readonly TeamMessageAction[];
}

export interface PostedMessage {
  readonly channel: string;
  readonly messageId: string;
}

export interface TeamFormInput {
  readonly inputId: string;
  readonly label: string;
  readonly initialValue: string;
  readonly multiline: boolean;
}

// A small form, such as the reply editor. The form id and the private value
// come back with the submitted inputs.
export interface TeamForm {
  readonly formId: string;
  readonly title: string;
  readonly submitLabel: string;
  readonly privateValue: string;
  readonly inputs: readonly TeamFormInput[];
}

export interface TeamChat {
  readonly name: string;
  post(destination: TeamChatDestination, message: TeamMessage): Promise<PostedMessage>;
  // Posts in the thread under an earlier message.
  reply(thread: PostedMessage, message: TeamMessage): Promise<PostedMessage>;
  // Replaces the content of an earlier message.
  update(posted: PostedMessage, message: TeamMessage): Promise<void>;
  // Opens a form for the person who pressed a button. The trigger is the
  // chat tool's own token from that button press.
  openForm(trigger: string, form: TeamForm): Promise<void>;
}
