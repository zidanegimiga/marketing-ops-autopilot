// Where a message goes, by purpose. Each adapter maps these to its own
// channels in configuration.
export const teamChatDestinations = ["leads"] as const;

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
}

export interface TeamMessageLink {
  readonly label: string;
  readonly url: string;
}

// A message described by its parts, so workflows never build vendor markup.
export interface TeamMessage {
  // For notifications and clients that cannot show the rest.
  readonly summary: string;
  readonly headline: string;
  readonly fields: readonly TeamMessageField[];
  readonly sections: readonly TeamMessageSection[];
  readonly links: readonly TeamMessageLink[];
}

export interface PostedMessage {
  readonly channel: string;
  readonly messageId: string;
}

export interface TeamChat {
  readonly name: string;
  post(destination: TeamChatDestination, message: TeamMessage): Promise<PostedMessage>;
}
