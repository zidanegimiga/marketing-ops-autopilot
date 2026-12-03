import type {
  Completion,
  CompletionRequest,
  ModelProvider,
} from "../application/model-provider.ts";

export type ScriptedAnswer = string | Error | ((request: CompletionRequest) => string);

export interface ScriptedModelProvider extends ModelProvider {
  readonly requests: CompletionRequest[];
}

// Returns prepared answers in order and remembers every request, so tests can
// check both what the model was asked and how the answer was handled.
export function createScriptedModelProvider(
  answers: readonly ScriptedAnswer[],
  model = "scripted-model",
): ScriptedModelProvider {
  const remaining = [...answers];
  const requests: CompletionRequest[] = [];

  return {
    provider: "scripted",
    model,
    requests,
    async complete(request): Promise<Completion> {
      requests.push(request);
      const answer = remaining.shift();
      if (answer === undefined) {
        throw new Error("The scripted model has no answers left");
      }
      if (answer instanceof Error) {
        throw answer;
      }
      const text = typeof answer === "function" ? answer(request) : answer;
      return { text, model };
    },
  };
}
