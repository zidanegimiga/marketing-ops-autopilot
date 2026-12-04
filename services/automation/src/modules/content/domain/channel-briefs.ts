import type { ChannelBrief, ContentChannel } from "./channel-brief.ts";

// The past approved pieces run from about 90 to 140 words. The upper limits
// keep drafts near that; the lower ones are loose, because a short draft
// costs the reviewer nothing, where hype or an invented figure does.
export const channelBriefs: Readonly<Record<ContentChannel, ChannelBrief>> = {
  linkedin: {
    channel: "linkedin",
    label: "LinkedIn post",
    pieces: 2,
    words: { min: 40, max: 180 },
    titleLabel: "Label",
    titleLimit: 80,
    hashtagLimit: 3,
    instructions: [
      "Write two LinkedIn posts from different angles: the first about the problem a reader may have, the second about how Halden deals with it.",
      "Open each post with a sentence that makes sense on its own.",
      "The title is a short label for the team; LinkedIn never shows it.",
      "If the source has an address, end the post with it. Then at most three hashtags on their own line, such as #Nairobi.",
    ].join("\n"),
  },
  newsletter: {
    channel: "newsletter",
    label: "Newsletter section",
    pieces: 1,
    words: { min: 60, max: 180 },
    titleLabel: "Heading",
    titleLimit: 80,
    hashtagLimit: 0,
    instructions: [
      "Write one section for the monthly customer newsletter: what the post is about and what the reader should do about it.",
      "The title is the section heading.",
      "If the source has an address, finish with a sentence pointing to the full post. No hashtags.",
    ].join("\n"),
  },
  email: {
    channel: "email",
    label: "Email",
    pieces: 1,
    words: { min: 60, max: 160 },
    titleLabel: "Subject",
    titleLimit: 70,
    hashtagLimit: 0,
    instructions: [
      "Write one short email to past customers about the post.",
      "The title is the subject line: plain and specific, not a teaser.",
      "Where it fits, ask for a reply, such as a photo of the problem or a good time to visit. No hashtags.",
      "Do not sign off: the signature is added after your text.",
    ].join("\n"),
    signOff: "The Halden team",
  },
};

export const allChannelBriefs: readonly ChannelBrief[] = Object.values(channelBriefs);
