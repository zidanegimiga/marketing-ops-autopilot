import type { CaseResult, EvaluationReport } from "./run-evaluation.ts";

// Plain text for the terminal: one line per case, the failed checks under it,
// and the score last.
export function formatEvaluationReport(report: EvaluationReport): string {
  const idWidth = Math.max(...report.cases.map((result) => result.id.length));
  const { passedCases, totalCases, share, threshold, passed } = report.score;

  return [
    `${report.evaluation} (model ${report.model})`,
    ...report.cases.flatMap((result) => formatCase(result, idWidth)),
    `${passedCases} of ${totalCases} cases passed (${percent(share)}), threshold ${percent(threshold)}: ${passed ? "PASS" : "FAIL"}`,
  ].join("\n");
}

function formatCase(result: CaseResult, idWidth: number): string[] {
  const attempts = result.attempts === 1 ? "1 attempt " : `${result.attempts} attempts`;
  const seconds = `${(result.milliseconds / 1000).toFixed(1)}s`;
  const line = `  ${result.passed ? "pass" : "FAIL"}  ${result.id.padEnd(idWidth)}  ${attempts}  ${seconds}`;

  if (result.error !== undefined) {
    return [line, `        error: ${result.error}`];
  }
  const failedChecks = result.checks
    .filter((check) => !check.passed)
    .map(
      (check) =>
        `        ${check.field}: expected ${check.expected}, got ${describe(check.actual)}`,
    );
  return [line, ...failedChecks];
}

function describe(value: unknown): string {
  return value === undefined ? "nothing" : JSON.stringify(value);
}

function percent(share: number): string {
  return `${Math.round(share * 100)}%`;
}
