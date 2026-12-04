import type { Classification, FeedbackItem } from "./feedback.ts";

// A correction applied after the model has classified an item. Each rule
// returns the classification unchanged when it does not apply.
export interface ClassificationRule {
  readonly description: string;
  apply(classification: Classification, item: FeedbackItem): Classification;
}

// The customer chose the stars, so they outrank a reading of the words.
const lowRatingIsNegative: ClassificationRule = {
  description: "1 or 2 stars is negative",
  apply: (classification, { rating }) =>
    rating !== undefined && rating <= 2 && classification.sentiment !== "negative"
      ? { ...classification, sentiment: "negative" }
      : classification,
};

const fiveStarsIsNotNegative: ClassificationRule = {
  description: "5 stars is not negative unless urgent",
  apply: (classification, { rating }) =>
    rating === 5 && classification.sentiment === "negative" && !classification.urgent
      ? { ...classification, sentiment: "positive" }
      : classification,
};

const urgentIsNegative: ClassificationRule = {
  description: "urgent is negative",
  apply: (classification) =>
    classification.urgent && classification.sentiment !== "negative"
      ? { ...classification, sentiment: "negative" }
      : classification,
};

export const classificationRules: readonly ClassificationRule[] = [
  lowRatingIsNegative,
  fiveStarsIsNotNegative,
  urgentIsNegative,
];

export interface SettledClassification {
  readonly classification: Classification;
  // The rules that changed the model's answer, for the run log.
  readonly corrections: readonly string[];
}

export function settleClassification(
  classification: Classification,
  item: FeedbackItem,
  rules: readonly ClassificationRule[] = classificationRules,
): SettledClassification {
  const corrections: string[] = [];
  let settled = classification;
  for (const rule of rules) {
    const next = rule.apply(settled, item);
    if (next !== settled) {
      corrections.push(rule.description);
      settled = next;
    }
  }
  return { classification: settled, corrections };
}
