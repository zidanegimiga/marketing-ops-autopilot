import { describe, expect, it } from "vitest";
import { createGenerateStructured } from "../../models/application/generate-structured.ts";
import { createScriptedModelProvider } from "../../models/testing/scripted-model-provider.ts";
import { sampleEmail, sampleReview } from "../testing/sample-feedback.ts";
import { createClassifyFeedback } from "./classify-feedback.ts";

const answer = (sentiment: string, topic: string, urgent = false) =>
  JSON.stringify({ sentiment, topic, urgent, summary: "Ceiling wet again after a repair." });

describe("classify feedback", () => {
  it("asks with the item and keeps an answer no rule changes", async () => {
    const provider = createScriptedModelProvider([answer("negative", "leak_after_work")]);
    const classify = createClassifyFeedback(createGenerateStructured(provider));

    const classified = await classify(sampleReview);

    expect(classified).toEqual({
      classification: {
        sentiment: "negative",
        topic: "leak_after_work",
        urgent: false,
        summary: "Ceiling wet again after a repair.",
      },
      corrections: [],
      model: "scripted-model",
      attempts: 1,
    });
    const prompt = provider.requests[0]?.messages[1]?.content;
    expect(prompt).toContain("A google review.\nStars: 2 of 5\nText:\nThey fixed our roof");
    expect(provider.requests[0]?.temperature).toBe(0);
  });

  it("lets the rating correct the model", async () => {
    const provider = createScriptedModelProvider([answer("neutral", "leak_after_work")]);

    const classified = await createClassifyFeedback(createGenerateStructured(provider))(
      sampleReview,
    );

    expect(classified.classification.sentiment).toBe("negative");
    expect(classified.corrections).toEqual(["1 or 2 stars is negative"]);
  });

  it("describes an email by its subject", async () => {
    const provider = createScriptedModelProvider([answer("neutral", "pricing")]);

    await createClassifyFeedback(createGenerateStructured(provider))(sampleEmail);

    expect(provider.requests[0]?.messages[1]?.content).toContain(
      "A support email.\nSubject: Invoice question\nText:",
    );
  });
});
