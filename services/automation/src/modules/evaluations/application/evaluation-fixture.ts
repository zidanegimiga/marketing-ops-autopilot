import { z } from "zod";
import { evaluationCheckSchema } from "../domain/evaluation-check.ts";

export const evaluationFixtureSchema = z.strictObject({
  evaluation: z.string().min(1),
  threshold: z.number().gt(0).max(1),
  cases: z
    .array(
      z.strictObject({
        id: z.string().min(1),
        input: z.unknown(),
        checks: z.array(evaluationCheckSchema).min(1),
      }),
    )
    .min(1)
    .refine((cases) => new Set(cases.map((testCase) => testCase.id)).size === cases.length, {
      error: "case ids must be unique",
    }),
});

export type EvaluationFixture = z.infer<typeof evaluationFixtureSchema>;
