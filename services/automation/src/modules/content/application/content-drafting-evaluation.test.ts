import { describe, expect, it } from "vitest";
import { createFixedClock } from "../../../shared/clock.ts";
import { createInMemoryKnowledgeRepository } from "../../knowledge/adapters/in-memory/in-memory-knowledge-repository.ts";
import { createKnowledgeBase } from "../../knowledge/application/knowledge-base.ts";
import { createHashingEmbedder } from "../../models/adapters/hashing/hashing-embedder.ts";
import { allChannelBriefs } from "../domain/channel-briefs.ts";
import { sampleSource } from "../testing/sample-content.ts";
import { createContentDraftingEvaluation } from "./content-drafting-evaluation.ts";
import type { ChannelRequest, DraftChannel } from "./draft-channel.ts";

const approvedPost = {
  id: "long-rains-gutter-check",
  kind: "approved_post" as const,
  title: "Check your gutters before the long rains",
  body: "Gutters overflow in the long rains.",
  metadata: { channel: "linkedin", topic: "gutters", approvedOn: "2026-03-02" },
};

describe("content drafting evaluation", () => {
  it("drafts every channel with examples and lists what was withheld", async () => {
    const requests: ChannelRequest[] = [];
    const draftChannel: DraftChannel = async (request) => {
      requests.push(request);
      const { channel } = request.brief;
      return {
        channel,
        pieces: [{ channel, position: 1, title: `${channel} title`, body: `${channel} text` }],
        withheld:
          channel === "linkedin"
            ? [{ channel, position: 2, problems: ["too long"] }]
            : channel === "email"
              ? [{ channel, position: null, problems: ["no JSON"] }]
              : [],
        model: "scripted-model",
        attempts: channel === "email" ? 2 : 1,
      };
    };
    const evaluation = createContentDraftingEvaluation({
      knowledge: createKnowledgeBase({
        repository: createInMemoryKnowledgeRepository(),
        embedder: createHashingEmbedder(),
        clock: createFixedClock(new Date("2026-12-04T09:00:00.000Z")),
      }),
      approvedPosts: [approvedPost],
      briefs: allChannelBriefs,
      draftChannel,
    });

    const answer = await evaluation.run(evaluation.inputSchema.parse(sampleSource));

    expect(answer).toEqual({
      output: {
        withheld: "linkedin-2 email",
        linkedin: "linkedin title\nlinkedin text",
        newsletter: "newsletter title\nnewsletter text",
        email: "email title\nemail text",
      },
      attempts: 2,
    });
    expect(requests[0]?.examples.map(({ id }) => id)).toEqual(["long-rains-gutter-check"]);
  });
});
