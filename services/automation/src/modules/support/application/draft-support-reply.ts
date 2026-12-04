import { z } from "zod";
import type { GenerateStructured } from "../../models/application/generate-structured.ts";
import { classifyFailure } from "../../runs/domain/step-failure.ts";
import type { Classification, FeedbackItem } from "../domain/feedback.ts";
import { checkReply, type DraftedSupportReply, replyWords } from "../domain/reply-checks.ts";
import { describeItem } from "./classify-feedback.ts";
import type { SupportSource } from "./find-support-sources.ts";

export interface SupportReplyRequest {
  readonly item: FeedbackItem;
  readonly classification: Classification;
  readonly sources: readonly SupportSource[];
}

// The reply to show in Slack with the sources it relies on, or none and the
// problems that withheld it.
export type SupportReplyDraft =
  | {
      readonly status: "drafted";
      readonly body: string;
      readonly cited: readonly SupportSource[];
      readonly model: string;
      readonly attempts: number;
    }
  | {
      readonly status: "withheld";
      readonly problems: readonly string[];
      readonly model: string;
      readonly attempts: number;
    };

export type DraftSupportReply = (request: SupportReplyRequest) => Promise<SupportReplyDraft>;

export const supportSignOff = "The Halden team";

const answerSchema = z.object({
  body: z.string().trim().min(1).max(3000),
  sources: z.array(z.number().int()).max(10),
});

const instructions = `You draft replies to customers for Halden Roofing & Exteriors, a roofing and gutter company in Nairobi, Kenya. A person checks every reply before it is sent.

Voice: calm, plain and specific. Thank the customer, say sorry when something went wrong, say what happens next and who will be in touch. Never argue and never blame the customer.

Rules:
- Use only facts from the numbered sources and the customer's own message. Every figure you write must appear in a source you cite or in the message.
- Never promise a refund, compensation, a discount or any payment unless a source you cite says so.
- Do not admit fault beyond what the customer reports. Do not invent names, dates or prices.
- For a public review: no address, phone number, email or job details, and move the conversation to a call.
- No exclamation marks, no emojis, no long dashes, no links, no hype, no placeholders in brackets.
- Do not greet with "Dear Customer" and do not sign off: the sign-off is added after your text.
- ${replyWords.min} to ${replyWords.max} words.
Answer with JSON only: {"body": the reply, "sources": the numbers of the sources the reply relies on}.`;

// Drafts a reply in one model call. A reply with problems gets one more try
// with the problems listed; if it still has problems it is withheld, and a
// person writes the reply. A model that cannot be reached fails the step so
// it is tried again.
export function createDraftSupportReply(generateStructured: GenerateStructured): DraftSupportReply {
  return async (request) => {
    try {
      return await draft(generateStructured, request);
    } catch (error) {
      const failure = classifyFailure(error);
      if (failure.kind === "transient") {
        throw failure;
      }
      return {
        status: "withheld",
        problems: [`the model's answer could not be used: ${failure.message}`],
        model: "unknown",
        attempts: 2,
      };
    }
  };
}

async function draft(
  generateStructured: GenerateStructured,
  request: SupportReplyRequest,
): Promise<SupportReplyDraft> {
  const prompt = describeRequest(request);
  const ask = async (text: string) => {
    const { value, model } = await generateStructured({
      system: instructions,
      prompt: text,
      schema: answerSchema,
      temperature: 0.3,
    });
    const reply: DraftedSupportReply = { body: value.body, cited: unique(value.sources) };
    return { reply, model, problems: checkReply(reply, request) };
  };

  const first = await ask(prompt);
  if (first.problems.length === 0) {
    return drafted(first.reply, request.sources, first.model, 1);
  }
  const second = await ask(
    [
      prompt,
      "",
      "Your last reply was:",
      first.reply.body,
      "",
      "It had these problems. Write it again without them:",
      ...first.problems.map((problem) => `- ${problem}`),
    ].join("\n"),
  );
  if (second.problems.length === 0) {
    return drafted(second.reply, request.sources, second.model, 2);
  }
  return { status: "withheld", problems: second.problems, model: second.model, attempts: 2 };
}

function drafted(
  reply: DraftedSupportReply,
  sources: readonly SupportSource[],
  model: string,
  attempts: number,
): SupportReplyDraft {
  return {
    status: "drafted",
    body: `${reply.body.trim()}\n\n${supportSignOff}`,
    cited: sources.filter(({ number }) => reply.cited.includes(number)),
    model,
    attempts,
  };
}

function describeRequest({ item, classification, sources }: SupportReplyRequest): string {
  return [
    describeItem(item),
    ...(item.customer.name === undefined ? [] : [`Customer's name: ${item.customer.name}`]),
    `Read as: ${classification.sentiment}, ${classification.topic.replaceAll("_", " ")}${classification.urgent ? ", urgent" : ""}`,
    "",
    sources.length === 0
      ? "There are no sources for this; say a named person will look into it and be in touch."
      : "Sources:",
    ...sources.map(({ number, kind, title, body }) =>
      [`[${number}] ${kind.replaceAll("_", " ")}: ${title}`, body].join("\n"),
    ),
    "",
    item.kind === "review"
      ? "Write the public reply to this review."
      : "Write the email reply to this message.",
  ].join("\n");
}

function unique(numbers: readonly number[]): number[] {
  return [...new Set(numbers)];
}
