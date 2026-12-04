import type { z } from "zod";

export interface EvaluationAnswer {
  readonly output: unknown;
  readonly attempts: number;
}

// One AI task under evaluation: how to read a case's input and how to get the
// task's answer for it. The cases and their checks live in fixture files.
export interface EvaluationDefinition<Input = unknown> {
  readonly name: string;
  // The model under test when it is not the configured chat model, such as
  // the embedding model for retrieval.
  readonly model?: string;
  readonly inputSchema: z.ZodType<Input>;
  run(input: Input): Promise<EvaluationAnswer>;
}
