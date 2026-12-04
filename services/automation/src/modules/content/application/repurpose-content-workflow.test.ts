import { describe, expect, it } from "vitest";
import { createFixedClock } from "../../../shared/clock.ts";
import { createRecordingStepRunner } from "../../runs/testing/recording-step-runner.ts";
import { createRecordingTeamChat } from "../../team-chat/testing/recording-team-chat.ts";
import { createInMemoryContentDraftRepository } from "../adapters/in-memory/in-memory-content-draft-repository.ts";
import { allChannelBriefs } from "../domain/channel-briefs.ts";
import { sampleSource } from "../testing/sample-content.ts";
import type { ChannelRequest, DraftChannel } from "./draft-channel.ts";
import type { ContentExamples } from "./find-examples.ts";
import { createRepurposeContentWorkflow } from "./repurpose-content-workflow.ts";

const now = new Date("2026-12-07T08:00:00.000Z");

const examples: ContentExamples = {
  byChannel: {
    linkedin: [{ id: "long-rains-gutter-check", title: "Gutters", body: "Approved." }],
    newsletter: [],
    email: [{ id: "after-the-storm", title: "After the storm", body: "Approved." }],
  },
  topic: "gutters",
};

// Drafts every piece except the second LinkedIn post, which is withheld.
const draftChannel: DraftChannel = async ({ brief }: ChannelRequest) => ({
  channel: brief.channel,
  pieces: [{ channel: brief.channel, position: 1, title: `${brief.label} title`, body: "Text." }],
  withheld:
    brief.pieces === 2
      ? [{ channel: brief.channel, position: 2, problems: ['"4,500" is not in the source'] }]
      : [],
  model: "scripted-model",
  attempts: 1,
});

function setUp() {
  const drafts = createInMemoryContentDraftRepository();
  const chat = createRecordingTeamChat();
  const requests: ChannelRequest[] = [];
  const workflow = createRepurposeContentWorkflow({
    briefs: allChannelBriefs,
    findExamples: async () => examples,
    draftChannel: (request) => {
      requests.push(request);
      return draftChannel(request);
    },
    drafts,
    teamChat: chat.chat,
    clock: createFixedClock(now),
  });
  return { drafts, chat, requests, workflow };
}

describe("repurpose content workflow", () => {
  it("drafts each channel with its own examples and saves the drafts", async () => {
    const { drafts, requests, workflow } = setUp();
    const { steps, ran } = createRecordingStepRunner("run-7");

    await workflow.execute(workflow.parseInput(sampleSource), steps);

    expect(requests.map(({ brief, examples }) => [brief.channel, examples.length])).toEqual([
      ["linkedin", 1],
      ["newsletter", 0],
      ["email", 1],
    ]);
    expect(ran).toEqual([
      "find-examples",
      "draft-linkedin",
      "draft-newsletter",
      "draft-email",
      "save-drafts",
      "post-for-review",
      "post-linkedin-1",
      "remember-linkedin-1",
      "post-newsletter-1",
      "remember-newsletter-1",
      "post-email-1",
      "remember-email-1",
    ]);
    expect(await drafts.find("run-7-email-1")).toMatchObject({
      runId: "run-7",
      sourceTitle: sampleSource.title,
      sourceUrl: sampleSource.url,
      topic: "gutters",
      channel: "email",
      position: 1,
      title: "Email title",
      examples: ["after-the-storm"],
      status: "awaiting",
      createdAt: now,
    });
    expect(await drafts.find("run-7-linkedin-2")).toBeUndefined();
  });

  it("posts the review request, then each draft in its thread, and remembers where", async () => {
    const { drafts, chat, workflow } = setUp();
    const { steps } = createRecordingStepRunner("run-7");

    await workflow.execute(workflow.parseInput(sampleSource), steps);

    expect(chat.posts).toHaveLength(1);
    expect(chat.posts[0]).toMatchObject({
      destination: "marketing",
      message: {
        headline: '3 drafts to review from "Sizing gutters for the long rains"',
        sections: [
          { text: "Each draft is in this thread. Approve, edit or reject it there." },
          { title: "LinkedIn post 2 of 2 withheld" },
        ],
      },
    });
    expect(chat.replies.map(({ thread, message }) => [thread.messageId, message.headline])).toEqual(
      [
        ["message-1", "LinkedIn post 1 of 2"],
        ["message-1", "Newsletter section"],
        ["message-1", "Email"],
      ],
    );
    expect((await drafts.find("run-7-newsletter-1"))?.reviewMessage).toEqual({
      channel: "marketing",
      messageId: "message-3",
      content: chat.replies[1]?.message,
    });
  });

  it("refuses a source too short to draft from", () => {
    const { workflow } = setUp();

    expect(() => workflow.parseInput({ ...sampleSource, body: "Too short." })).toThrow();
  });

  it("drafts nothing again on a resend that finds the drafts done", async () => {
    const { requests, workflow } = setUp();
    const first = createRecordingStepRunner("run-7");
    await workflow.execute(sampleSource, first.steps);
    requests.length = 0;

    const resent = createRecordingStepRunner("run-7", Object.fromEntries(first.outputs));
    await workflow.execute(sampleSource, resent.steps);

    expect(requests).toEqual([]);
    expect(resent.ran).toEqual([]);
  });
});
