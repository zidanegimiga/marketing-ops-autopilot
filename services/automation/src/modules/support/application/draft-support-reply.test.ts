import { describe, expect, it } from "vitest";
import { createGenerateStructured } from "../../models/application/generate-structured.ts";
import { createScriptedModelProvider } from "../../models/testing/scripted-model-provider.ts";
import { transientFailure } from "../../runs/domain/step-failure.ts";
import { replyText, sampleReview, sampleSources } from "../testing/sample-feedback.ts";
import { createDraftSupportReply } from "./draft-support-reply.ts";

const classification = {
  sentiment: "negative" as const,
  topic: "leak_after_work" as const,
  urgent: false,
  summary: "Ceiling wet again after a repair.",
};

const request = { item: sampleReview, classification, sources: sampleSources };

const goodBody = replyText(60, "The repair has a 2 year warranty, so the inspection is free.");

const answer = (body: string, sources: number[]) => JSON.stringify({ body, sources });

function draftWith(answers: Parameters<typeof createScriptedModelProvider>[0]) {
  const provider = createScriptedModelProvider(answers);
  return { provider, draftReply: createDraftSupportReply(createGenerateStructured(provider)) };
}

describe("draft support reply", () => {
  it("drafts with the numbered sources, signs the reply and lists what it cites", async () => {
    const { provider, draftReply } = draftWith([answer(goodBody, [1, 1])]);

    const draft = await draftReply(request);

    expect(draft).toEqual({
      status: "drafted",
      body: `${goodBody}\n\nThe Halden team`,
      cited: [sampleSources[0]],
      model: "scripted-model",
      attempts: 1,
    });
    const prompt = provider.requests[0]?.messages[1]?.content ?? "";
    expect(prompt).toContain("Customer's name: Grace Wairimu");
    expect(prompt).toContain("Read as: negative, leak after work");
    expect(prompt).toContain("[1] policy: Workmanship warranty\nEvery repair carries");
    expect(prompt).toContain("Write the public reply to this review.");
  });

  it("asks again with the problems listed and keeps the fixed reply", async () => {
    const { provider, draftReply } = draftWith([
      answer(replyText(60, "We will refund you."), [1]),
      answer(goodBody, [1]),
    ]);

    const draft = await draftReply(request);

    expect(draft).toMatchObject({ status: "drafted", attempts: 2 });
    expect(provider.requests[1]?.messages[1]?.content).toContain(
      '- it says "refund", which no cited source covers; do not promise money in a first reply',
    );
  });

  it("withholds a reply that still has problems, or an answer that is not JSON", async () => {
    const stillWrong = draftWith([answer("Sorry.", [1]), answer("Sorry again.", [1])]);
    const notJson = draftWith(["not json", "still not json"]);

    expect(await stillWrong.draftReply(request)).toEqual({
      status: "withheld",
      problems: ["the reply has 2 words; it needs 40 to 160"],
      model: "scripted-model",
      attempts: 2,
    });
    expect(await notJson.draftReply(request)).toMatchObject({
      status: "withheld",
      problems: [expect.stringContaining("the model's answer could not be used")],
    });
  });

  it("says when there are no sources", async () => {
    const { provider, draftReply } = draftWith([answer(replyText(60), [])]);

    const draft = await draftReply({ ...request, sources: [] });

    expect(draft).toMatchObject({ status: "drafted", cited: [] });
    expect(provider.requests[0]?.messages[1]?.content).toContain("There are no sources for this");
  });

  it("fails the step when the model cannot be reached", async () => {
    const { draftReply } = draftWith([transientFailure("Ollama is not running")]);

    await expect(draftReply(request)).rejects.toMatchObject({ kind: "transient" });
  });
});
