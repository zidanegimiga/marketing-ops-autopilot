import { describe, expect, it } from "vitest";
import { sampleReview } from "../testing/sample-feedback.ts";
import { settleClassification } from "./classification-rules.ts";
import type { Classification } from "./feedback.ts";

const read = (overrides: Partial<Classification>): Classification => ({
  sentiment: "neutral",
  topic: "leak_after_work",
  urgent: false,
  summary: "Ceiling wet again after a repair.",
  ...overrides,
});

describe("settling a classification", () => {
  it("keeps the model's answer when no rule applies", () => {
    const model = read({ sentiment: "negative" });

    expect(settleClassification(model, sampleReview)).toEqual({
      classification: model,
      corrections: [],
    });
  });

  it("reads 1 or 2 stars as negative whatever the words say", () => {
    const settled = settleClassification(read({ sentiment: "positive" }), {
      ...sampleReview,
      rating: 1,
    });

    expect(settled).toEqual({
      classification: read({ sentiment: "negative" }),
      corrections: ["1 or 2 stars is negative"],
    });
  });

  it("does not read 5 stars as negative unless the item is urgent", () => {
    const fiveStars = { ...sampleReview, rating: 5 };

    expect(
      settleClassification(read({ sentiment: "negative", topic: "praise" }), fiveStars)
        .classification.sentiment,
    ).toBe("positive");
    expect(
      settleClassification(read({ sentiment: "negative", urgent: true }), fiveStars).corrections,
    ).toEqual([]);
  });

  it("treats urgent items as negative, emails included", () => {
    const { rating: _rating, ...email } = sampleReview;

    expect(settleClassification(read({ urgent: true }), email)).toEqual({
      classification: read({ urgent: true, sentiment: "negative" }),
      corrections: ["urgent is negative"],
    });
  });
});
