export interface EvaluationScore {
  readonly passedCases: number;
  readonly totalCases: number;
  readonly share: number;
  readonly threshold: number;
  readonly passed: boolean;
}

// An evaluation passes when the share of passing cases reaches its threshold.
// An evaluation without cases never passes.
export function scoreEvaluation(
  caseOutcomes: readonly { readonly passed: boolean }[],
  threshold: number,
): EvaluationScore {
  const passedCases = caseOutcomes.filter((outcome) => outcome.passed).length;
  const totalCases = caseOutcomes.length;
  const share = totalCases === 0 ? 0 : passedCases / totalCases;
  return {
    passedCases,
    totalCases,
    share,
    threshold,
    passed: totalCases > 0 && share >= threshold,
  };
}
