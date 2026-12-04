import { z } from "zod";
import type { GenerateStructured } from "../../models/application/generate-structured.ts";
import {
  type SettledClassification,
  settleClassification,
} from "../domain/classification-rules.ts";
import { type FeedbackItem, feedbackTopics, sentiments } from "../domain/feedback.ts";

const classificationSchema = z.object({
  sentiment: z.enum(sentiments),
  topic: z.enum(feedbackTopics),
  urgent: z.boolean(),
  summary: z.string().trim().min(1).max(300),
});

export interface ClassifiedFeedback extends SettledClassification {
  readonly model: string;
  readonly attempts: number;
}

export type ClassifyFeedback = (item: FeedbackItem) => Promise<ClassifiedFeedback>;

const instructions = `You sort customer feedback for Halden Roofing & Exteriors, a roofing and gutter company in Nairobi, Kenya. Each item is a public review or a support email.

Answer with JSON only:
- sentiment: "negative" when the customer is unhappy or reports a problem with our work or service, "positive" when they are pleased, "neutral" for questions and requests.
- topic, the closest one:
  leak_after_work: a leak in a roof we worked on
  workmanship: the quality or finish of our work, mess left behind
  delay: late start, late crew, the job taking too long
  communication: not called back, not kept informed
  pricing: quotes, invoices, fees, payments, deposits
  warranty: what the warranty covers
  property_damage: something damaged during our work
  staff_conduct: how a crew member or staff member behaved
  praise: thanks with no problem
  new_enquiry: asking for a new job or a quote
  other: anything else
- urgent: true only when water is coming in now, something is unsafe, or the customer threatens to go public, to a lawyer or to stop paying.
- summary: one plain sentence saying what happened, without the customer's name or contact details.`;

// Classifies one item, then lets the rating rules correct the model.
export function createClassifyFeedback(generateStructured: GenerateStructured): ClassifyFeedback {
  return async (item) => {
    const { value, model, attempts } = await generateStructured({
      system: instructions,
      prompt: describeItem(item),
      schema: classificationSchema,
      temperature: 0,
    });
    return { ...settleClassification(value, item), model, attempts };
  };
}

export function describeItem(item: FeedbackItem): string {
  return [
    item.kind === "review" ? `A ${item.source} review.` : "A support email.",
    ...(item.rating === undefined ? [] : [`Stars: ${item.rating} of 5`]),
    ...(item.subject === undefined ? [] : [`Subject: ${item.subject}`]),
    "Text:",
    item.text,
  ].join("\n");
}
