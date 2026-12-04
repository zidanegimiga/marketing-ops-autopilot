import { z } from "zod";

export const feedbackKinds = ["review", "support_email"] as const;
export const feedbackSources = ["google", "facebook", "email"] as const;

export const sentiments = ["negative", "neutral", "positive"] as const;

// A fixed list, so the weekly themes can be counted and compared.
export const feedbackTopics = [
  "leak_after_work",
  "workmanship",
  "delay",
  "communication",
  "pricing",
  "warranty",
  "property_damage",
  "staff_conduct",
  "praise",
  "new_enquiry",
  "other",
] as const;

// "leak_after_work" becomes "Leak after work".
export function topicLabel(topic: FeedbackTopic): string {
  const words = topic.replaceAll("_", " ");
  return `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
}

export type FeedbackKind = (typeof feedbackKinds)[number];
export type Sentiment = (typeof sentiments)[number];
export type FeedbackTopic = (typeof feedbackTopics)[number];

const optionalText = (maximum: number) => z.string().trim().min(1).max(maximum).optional();

// A review or a support email, as n8n sends it.
export const feedbackItemSchema = z.object({
  kind: z.enum(feedbackKinds),
  source: z.enum(feedbackSources),
  customer: z
    .object({
      name: optionalText(200),
      email: z.email().optional(),
      phone: optionalText(40),
    })
    .default({}),
  // Stars, for reviews.
  rating: z.number().int().min(1).max(5).optional(),
  subject: optionalText(300),
  text: z.string().trim().min(1).max(5000),
  receivedAt: z.iso.datetime({ offset: true }),
  // Where to find it, such as the review's address.
  reference: optionalText(500),
});

export type FeedbackItem = z.infer<typeof feedbackItemSchema>;

export interface Classification {
  readonly sentiment: Sentiment;
  readonly topic: FeedbackTopic;
  readonly urgent: boolean;
  // One sentence for the Slack message.
  readonly summary: string;
}
