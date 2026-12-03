import { z } from "zod";
import { permanentFailure } from "../../runs/domain/step-failure.ts";
import type { ChatMessage, ModelProvider } from "./model-provider.ts";

export interface StructuredRequest<Output> {
  readonly system: string;
  readonly prompt: string;
  readonly schema: z.ZodType<Output>;
  readonly temperature?: number;
}

export interface StructuredResult<Output> {
  readonly value: Output;
  readonly attempts: number;
  readonly model: string;
}

export type GenerateStructured = <Output>(
  request: StructuredRequest<Output>,
) => Promise<StructuredResult<Output>>;

type AnswerCheck<Output> =
  | { readonly fits: true; readonly value: Output }
  | { readonly fits: false; readonly problems: readonly string[] };

// Asks for JSON that fits a Zod schema. A model that misses gets one more
// chance with the problems listed; a second miss fails the step for good.
export function createGenerateStructured(provider: ModelProvider): GenerateStructured {
  return async function generateStructured<Output>(request: StructuredRequest<Output>) {
    const responseSchema = z.toJSONSchema(request.schema) as Record<string, unknown>;
    const temperature = request.temperature ?? 0;
    const messages: ChatMessage[] = [
      { role: "system", content: request.system },
      { role: "user", content: request.prompt },
    ];

    const first = await provider.complete({ messages, responseSchema, temperature });
    const firstCheck = checkAnswer(first.text, request.schema);
    if (firstCheck.fits) {
      return { value: firstCheck.value, attempts: 1, model: first.model };
    }

    const repairMessages: ChatMessage[] = [
      ...messages,
      { role: "assistant", content: first.text },
      { role: "user", content: repairPrompt(firstCheck.problems) },
    ];
    const second = await provider.complete({
      messages: repairMessages,
      responseSchema,
      temperature,
    });
    const secondCheck = checkAnswer(second.text, request.schema);
    if (secondCheck.fits) {
      return { value: secondCheck.value, attempts: 2, model: second.model };
    }
    throw permanentFailure(
      `${provider.model} did not return valid JSON after 2 attempts: ${secondCheck.problems.join("; ")}`,
    );
  };
}

function checkAnswer<Output>(text: string, schema: z.ZodType<Output>): AnswerCheck<Output> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(withoutCodeFence(text));
  } catch {
    return { fits: false, problems: ["the answer is not valid JSON"] };
  }
  const result = schema.safeParse(parsed);
  if (result.success) {
    return { fits: true, value: result.data };
  }
  return {
    fits: false,
    problems: result.error.issues.map(
      (issue) => `${issue.path.join(".") || "(answer)"}: ${issue.message}`,
    ),
  };
}

// Small models sometimes wrap JSON in a markdown code fence despite the schema.
function withoutCodeFence(text: string): string {
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/.exec(text.trim());
  return fenced?.[1] ?? text.trim();
}

function repairPrompt(problems: readonly string[]): string {
  return [
    "Your answer did not match the required JSON schema:",
    ...problems.map((problem) => `- ${problem}`),
    "Reply again with only the corrected JSON.",
  ].join("\n");
}
