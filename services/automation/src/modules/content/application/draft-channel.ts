import { z } from "zod";
import type { GenerateStructured } from "../../models/application/generate-structured.ts";
import { classifyFailure } from "../../runs/domain/step-failure.ts";
import type { ChannelBrief, ContentChannel, DraftPiece } from "../domain/channel-brief.ts";
import type { ContentSource } from "../domain/content-source.ts";
import { checkDraft, type DraftText } from "../domain/draft-checks.ts";
import type { ContentExample } from "./find-examples.ts";

// A draft that still had problems after the second try, or a whole channel
// whose answer could not be used (no position).
export interface WithheldDraft {
  readonly channel: ContentChannel;
  readonly position: number | null;
  readonly problems: readonly string[];
}

export interface ChannelDrafts {
  readonly channel: ContentChannel;
  readonly pieces: readonly DraftPiece[];
  readonly withheld: readonly WithheldDraft[];
  readonly model: string;
  readonly attempts: number;
}

export interface ChannelRequest {
  readonly brief: ChannelBrief;
  readonly source: ContentSource;
  readonly examples: readonly ContentExample[];
}

export type DraftChannel = (request: ChannelRequest) => Promise<ChannelDrafts>;

const voice = `You turn a blog post or talk by Halden Roofing & Exteriors, a roofing and gutter company in Nairobi, Kenya, into pieces for other channels.

Voice: plain, local and practical, like the approved examples. Short sentences. Speak to homeowners and building managers as "you" and of Halden as "we".

Rules:
- Use only facts from the source. Every figure you write must appear in the source, written the same way. If the source gives no figure, use none.
- No prices, dates or promises the source does not make.
- No exclamation marks, no emojis, no long dashes, and no hype such as "game changer" or "unbeatable".
- No placeholders in square or curly brackets.
- The only web address you may use is the source's own.
- Answer with JSON only.`;

// Drafts one channel's pieces in one model call. Drafts with problems get one
// more try with the problems listed; after that, each position keeps the
// first version without problems, and is withheld if it has none. A model
// that cannot be reached fails the step, so it is tried again; an answer that
// is not usable JSON withholds the channel.
export function createDraftChannel(generateStructured: GenerateStructured): DraftChannel {
  return async (request) => {
    try {
      return await draft(generateStructured, request);
    } catch (error) {
      const failure = classifyFailure(error);
      if (failure.kind === "transient") {
        throw failure;
      }
      return {
        channel: request.brief.channel,
        pieces: [],
        withheld: [
          {
            channel: request.brief.channel,
            position: null,
            problems: [`the model's answer could not be used: ${failure.message}`],
          },
        ],
        model: "unknown",
        attempts: 2,
      };
    }
  };
}

async function draft(
  generateStructured: GenerateStructured,
  { brief, source, examples }: ChannelRequest,
): Promise<ChannelDrafts> {
  const schema = z.object({
    pieces: z
      .array(
        z.object({
          title: z.string().trim().min(1).max(300),
          body: z.string().trim().min(1).max(5000),
        }),
      )
      .length(brief.pieces),
  });
  const system = `${voice}\n\n${brief.instructions}`;
  const prompt = describeRequest(brief, source, examples);
  const ask = async (text: string) => {
    const { value, model } = await generateStructured({
      system,
      prompt: text,
      schema,
      temperature: 0.4,
    });
    return { pieces: value.pieces, model };
  };
  const check = (pieces: readonly DraftText[]) =>
    pieces.map((piece) => checkDraft(piece, { source, brief }));

  const first = await ask(prompt);
  const firstProblems = check(first.pieces);
  if (firstProblems.every((problems) => problems.length === 0)) {
    return result(brief, numbered(first.pieces), [], first.model, 1);
  }

  const second = await ask(retryPrompt(prompt, first.pieces, firstProblems));
  const secondProblems = check(second.pieces);
  const kept: NumberedText[] = [];
  const withheld: WithheldDraft[] = [];
  second.pieces.forEach((piece, index) => {
    if (secondProblems[index]?.length === 0) {
      kept.push({ ...piece, position: index + 1 });
      return;
    }
    const earlier = first.pieces[index];
    if (earlier !== undefined && firstProblems[index]?.length === 0) {
      kept.push({ ...earlier, position: index + 1 });
      return;
    }
    withheld.push({
      channel: brief.channel,
      position: index + 1,
      problems: secondProblems[index] ?? [],
    });
  });
  return result(brief, kept, withheld, second.model, 2);
}

function result(
  brief: ChannelBrief,
  pieces: readonly NumberedText[],
  withheld: readonly WithheldDraft[],
  model: string,
  attempts: number,
): ChannelDrafts {
  return {
    channel: brief.channel,
    pieces: pieces.map((piece) => ({
      channel: brief.channel,
      position: piece.position,
      title: piece.title.trim(),
      body: withSignOff(piece.body.trim(), brief.signOff),
    })),
    withheld,
    model,
    attempts,
  };
}

// Positions stay those the model gave, so a withheld second post leaves the
// first as post 1.
interface NumberedText extends DraftText {
  readonly position: number;
}

function numbered(pieces: readonly DraftText[]): NumberedText[] {
  return pieces.map((piece, index) => ({ ...piece, position: index + 1 }));
}

function withSignOff(body: string, signOff: string | undefined): string {
  if (signOff === undefined || body.toLowerCase().endsWith(signOff.toLowerCase())) {
    return body;
  }
  return `${body}\n\n${signOff}`;
}

function describeRequest(
  brief: ChannelBrief,
  source: ContentSource,
  examples: readonly ContentExample[],
): string {
  const count = brief.pieces === 1 ? `one ${brief.label}` : `${brief.pieces} ${brief.label}s`;
  return [
    `Source: ${source.kind === "blog_post" ? "blog post" : "transcript"} "${source.title}"`,
    `Address: ${source.url ?? "none, so include no link"}`,
    "",
    source.body,
    "",
    ...(examples.length === 0
      ? ["There are no approved examples for this channel yet."]
      : [
          `Approved ${brief.label}s by Halden, for voice and length only. Do not reuse their facts:`,
          ...examples.flatMap((example, index) => [
            "",
            `Example ${index + 1}: ${example.title}`,
            example.body,
          ]),
        ]),
    "",
    `Write ${count} from the source, each ${brief.words.min} to ${brief.words.max} words, with a ${brief.titleLabel.toLowerCase()} of at most ${brief.titleLimit} characters.`,
    'Answer as {"pieces": [{"title": "...", "body": "..."}]}.',
  ].join("\n");
}

function retryPrompt(
  prompt: string,
  pieces: readonly DraftText[],
  problems: readonly (readonly string[])[],
): string {
  return [
    prompt,
    "",
    "Your last answer was:",
    JSON.stringify({ pieces }),
    "",
    "These drafts had problems:",
    ...problems.flatMap((list, index) =>
      list.length === 0 ? [] : [`Draft ${index + 1}:`, ...list.map((problem) => `- ${problem}`)],
    ),
    "",
    "Write all the drafts again with these fixed, keeping what was good.",
  ].join("\n");
}
