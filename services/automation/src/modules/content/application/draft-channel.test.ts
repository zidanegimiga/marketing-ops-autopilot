import { describe, expect, it } from "vitest";
import { createGenerateStructured } from "../../models/application/generate-structured.ts";
import { createScriptedModelProvider } from "../../models/testing/scripted-model-provider.ts";
import { transientFailure } from "../../runs/domain/step-failure.ts";
import { channelBriefs } from "../domain/channel-briefs.ts";
import { plainBody, sampleSource } from "../testing/sample-content.ts";
import { createDraftChannel } from "./draft-channel.ts";

const answer = (...pieces: Array<{ title: string; body: string }>) => JSON.stringify({ pieces });

const goodPost = { title: "Gutter sizes", body: plainBody(80, "Most homes need 125 mm gutters.") };
const otherPost = { title: "How we fit them", body: plainBody(90) };
const inventedFigure = { title: "Gutter prices", body: plainBody(80, "Gutters cost KES 4,500.") };

const examples = [{ id: "long-rains", title: "Check your gutters", body: "Approved text." }];

function draftWith(answers: Parameters<typeof createScriptedModelProvider>[0]) {
  const provider = createScriptedModelProvider(answers);
  return { provider, draftChannel: createDraftChannel(createGenerateStructured(provider)) };
}

describe("draft channel", () => {
  it("asks once with the source, the examples and the brief, and keeps drafts without problems", async () => {
    const { provider, draftChannel } = draftWith([answer(goodPost, otherPost)]);

    const drafts = await draftChannel({
      brief: channelBriefs.linkedin,
      source: sampleSource,
      examples,
    });

    expect(drafts).toEqual({
      channel: "linkedin",
      pieces: [
        { channel: "linkedin", position: 1, ...goodPost },
        { channel: "linkedin", position: 2, ...otherPost },
      ],
      withheld: [],
      model: "scripted-model",
      attempts: 1,
    });
    const [system, prompt] = provider.requests[0]?.messages.map(({ content }) => content) ?? [];
    expect(system).toContain("Every figure you write must appear in the source");
    expect(system).toContain("Write two LinkedIn posts from different angles");
    expect(prompt).toContain('Source: blog post "Sizing gutters for the long rains"');
    expect(prompt).toContain("Address: https://halden.example/blog/gutter-sizing");
    expect(prompt).toContain("Example 1: Check your gutters\nApproved text.");
    expect(prompt).toContain("Write 2 LinkedIn posts from the source, each 40 to 180 words");
  });

  it("says when there are no examples or no address", async () => {
    const { provider, draftChannel } = draftWith([answer(goodPost)]);
    const { url: _url, ...withoutAddress } = sampleSource;

    await draftChannel({ brief: channelBriefs.newsletter, source: withoutAddress, examples: [] });

    const prompt = provider.requests[0]?.messages[1]?.content;
    expect(prompt).toContain("Address: none, so include no link");
    expect(prompt).toContain("There are no approved examples for this channel yet.");
    expect(prompt).toContain("Write one Newsletter section from the source");
  });

  it("asks again with the problems listed and keeps the fixed drafts", async () => {
    const { provider, draftChannel } = draftWith([
      answer(inventedFigure, otherPost),
      answer(goodPost, otherPost),
    ]);

    const drafts = await draftChannel({
      brief: channelBriefs.linkedin,
      source: sampleSource,
      examples,
    });

    expect(drafts.attempts).toBe(2);
    expect(drafts.withheld).toEqual([]);
    expect(drafts.pieces.map(({ title }) => title)).toEqual(["Gutter sizes", "How we fit them"]);
    const retry = provider.requests[1]?.messages[1]?.content ?? "";
    expect(retry).toContain(
      'Draft 1:\n- "4,500" is not in the source; use only figures the source gives',
    );
    expect(retry).not.toContain("Draft 2:");
  });

  it("keeps an earlier draft without problems and withholds one that never had none", async () => {
    const { draftChannel } = draftWith([
      answer(inventedFigure, otherPost),
      answer(inventedFigure, { ...otherPost, body: `${otherPost.body}!` }),
    ]);

    const drafts = await draftChannel({
      brief: channelBriefs.linkedin,
      source: sampleSource,
      examples,
    });

    expect(drafts.pieces).toEqual([{ channel: "linkedin", position: 2, ...otherPost }]);
    expect(drafts.withheld).toEqual([
      {
        channel: "linkedin",
        position: 1,
        problems: ['"4,500" is not in the source; use only figures the source gives'],
      },
    ]);
  });

  it("signs emails in code once", async () => {
    const body = plainBody(90);
    const { draftChannel } = draftWith([
      answer({ title: "Your gutters", body }),
      answer({ title: "Your gutters", body: `${body}\n\nThe Halden team` }),
    ]);
    const request = { brief: channelBriefs.email, source: sampleSource, examples };

    const signed = await draftChannel(request);
    const alreadySigned = await draftChannel(request);

    expect(signed.pieces[0]?.body).toBe(`${body}\n\nThe Halden team`);
    expect(alreadySigned.pieces[0]?.body).toBe(`${body}\n\nThe Halden team`);
  });

  it("withholds the channel when the answer is not usable JSON twice", async () => {
    const { draftChannel } = draftWith(["not json", "still not json"]);

    const drafts = await draftChannel({
      brief: channelBriefs.email,
      source: sampleSource,
      examples,
    });

    expect(drafts).toEqual({
      channel: "email",
      pieces: [],
      withheld: [
        {
          channel: "email",
          position: null,
          problems: [
            "the model's answer could not be used: scripted-model did not return valid JSON after 2 attempts: the answer is not valid JSON",
          ],
        },
      ],
      model: "unknown",
      attempts: 2,
    });
  });

  it("fails the step when the model cannot be reached, so it is tried again", async () => {
    const { draftChannel } = draftWith([transientFailure("Ollama is not running")]);

    await expect(
      draftChannel({ brief: channelBriefs.email, source: sampleSource, examples }),
    ).rejects.toMatchObject({ kind: "transient", message: "Ollama is not running" });
  });
});
