import { z } from "zod";

export const evaluationCheckSchema = z.union([
  z.strictObject({
    field: z.string().min(1),
    equals: z.union([z.string(), z.number(), z.boolean()]),
  }),
  z.strictObject({ field: z.string().min(1), matches: z.string().min(1) }),
  z.strictObject({ field: z.string().min(1), notMatches: z.string().min(1) }),
  z.strictObject({ field: z.string().min(1), isNull: z.literal(true) }),
]);

export type EvaluationCheck = z.infer<typeof evaluationCheckSchema>;

export interface CheckResult {
  readonly field: string;
  readonly passed: boolean;
  readonly expected: string;
  readonly actual: unknown;
}

// Checks one field of a model's output. Fields are dotted paths such as
// "contact.phone". Patterns ignore case so a check does not fail on "Karen"
// versus "karen".
export function applyCheck(check: EvaluationCheck, output: unknown): CheckResult {
  const actual = readField(output, check.field);

  if ("equals" in check) {
    return {
      field: check.field,
      passed: actual === check.equals,
      expected: `equals ${JSON.stringify(check.equals)}`,
      actual,
    };
  }
  if ("matches" in check) {
    return {
      field: check.field,
      passed: typeof actual === "string" && new RegExp(check.matches, "i").test(actual),
      expected: `matches /${check.matches}/i`,
      actual,
    };
  }
  if ("notMatches" in check) {
    return {
      field: check.field,
      passed: typeof actual === "string" && !new RegExp(check.notMatches, "i").test(actual),
      expected: `does not match /${check.notMatches}/i`,
      actual,
    };
  }
  return { field: check.field, passed: actual === null, expected: "is null", actual };
}

function readField(value: unknown, path: string): unknown {
  let current = value;
  for (const key of path.split(".")) {
    if (typeof current !== "object" || current === null || !(key in current)) {
      return undefined;
    }
    current = (current as Record<string, unknown>)[key];
  }
  return current;
}
