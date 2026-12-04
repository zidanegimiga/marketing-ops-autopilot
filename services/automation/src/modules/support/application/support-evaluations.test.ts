import { describe, expect, it } from "vitest";
import { createFixedClock } from "../../../shared/clock.ts";
import { createInMemoryKnowledgeRepository } from "../../knowledge/adapters/in-memory/in-memory-knowledge-repository.ts";
import { createKnowledgeBase } from "../../knowledge/application/knowledge-base.ts";
import { createHashingEmbedder } from "../../models/adapters/hashing/hashing-embedder.ts";
import { sampleEmail, sampleReview } from "../testing/sample-feedback.ts";
import type { ClassifyFeedback } from "./classify-feedback.ts";
import type { DraftSupportReply } from "./draft-support-reply.ts";
import {
  createFeedbackTriageEvaluation,
  createSupportReplyEvaluation,
} from "./support-evaluations.ts";

const classify: ClassifyFeedback = async () => ({
  classification: { sentiment: "neutral", topic: "pricing", urgent: false, summary: "Fee." },
  corrections: [],
  model: "scripted-model",
  attempts: 2,
});

const policy = {
  id: "call-out-fee",
  kind: "policy" as const,
  title: "Call-out fee",
  body: "The site visit fee comes off the invoice when the work is booked.",
  metadata: { topic: "pricing" },
};

describe("support evaluations", () => {
  it("answers the classification for feedback triage", async () => {
    const evaluation = createFeedbackTriageEvaluation(classify);

    expect(await evaluation.run(sampleReview)).toEqual({
      output: { sentiment: "neutral", topic: "pricing", urgent: false, summary: "Fee." },
      attempts: 2,
    });
  });

  it("drafts with indexed sources and reports what was cited or withheld", async () => {
    const replies: Array<Awaited<ReturnType<DraftSupportReply>>> = [];
    const draftReply: DraftSupportReply = async ({ sources }) => {
      const reply =
        replies.length === 0
          ? {
              status: "drafted" as const,
              body: "Reply",
              cited: sources,
              model: "m",
              attempts: 1,
            }
          : { status: "withheld" as const, problems: ["too short"], model: "m", attempts: 2 };
      replies.push(reply);
      return reply;
    };
    const evaluation = createSupportReplyEvaluation({
      knowledge: createKnowledgeBase({
        repository: createInMemoryKnowledgeRepository(),
        embedder: createHashingEmbedder(),
        clock: createFixedClock(new Date("2026-12-04T09:00:00.000Z")),
      }),
      supportDocuments: [policy],
      classify,
      draftReply,
    });

    expect(await evaluation.run(sampleEmail)).toEqual({
      output: { withheld: "", cited: "call-out-fee", body: "Reply" },
      attempts: 1,
    });
    expect(await evaluation.run(sampleEmail)).toEqual({
      output: { withheld: "too short", cited: "", body: "" },
      attempts: 2,
    });
  });
});
