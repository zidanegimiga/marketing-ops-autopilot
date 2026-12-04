export const contentChannels = ["linkedin", "newsletter", "email"] as const;

export type ContentChannel = (typeof contentChannels)[number];

// One drafted piece. Position counts from 1 within its channel.
export interface DraftPiece {
  readonly channel: ContentChannel;
  readonly position: number;
  readonly title: string;
  readonly body: string;
}

// How one channel is drafted and checked. Adding a channel means adding a
// brief; the workflow and the checks read everything from here.
export interface ChannelBrief {
  readonly channel: ContentChannel;
  // "LinkedIn post", for messages and prompts.
  readonly label: string;
  readonly pieces: number;
  readonly words: { readonly min: number; readonly max: number };
  // What the title is on this channel, such as "Subject".
  readonly titleLabel: string;
  readonly titleLimit: number;
  readonly hashtagLimit: number;
  // Lines of the prompt that only apply to this channel.
  readonly instructions: string;
  // Added after the checks, so the model never has to write it.
  readonly signOff?: string;
}
