import { z } from "zod";
import type { EvaluationDefinition } from "../../evaluations/application/evaluation-definition.ts";
import { channels } from "../domain/measurement.ts";
import { metricDetails, type ReportMetric, type ReportTable } from "../domain/report-table.ts";
import { describeHeadline, describePick } from "../domain/summary-text.ts";
import type { WriteSummary } from "./write-summary.ts";

const weekSchema = z.object({ start: z.string(), end: z.string() });
const figure = z.number().nullable();

const tableSchema = z.object({
  week: weekSchema,
  comparedWith: weekSchema,
  rows: z.array(
    z.object({
      channel: z.enum([...channels, "all"]),
      metric: z.enum(Object.keys(metricDetails) as [ReportMetric, ...ReportMetric[]]),
      thisWeek: figure,
      lastWeek: figure,
      changePercent: figure,
    }),
  ),
});

// Measures writeSummary on report tables in fixtures/evaluations/report-summary.json.
// The output is the summary as it is posted, with the highlights in one text
// so checks can look for a subject anywhere in them, and the model's notes on
// their own so checks can look at its words alone.
export function createReportSummaryEvaluation(
  writeSummary: WriteSummary,
): EvaluationDefinition<ReportTable> {
  return {
    name: "report-summary",
    inputSchema: tableSchema,
    async run(table) {
      const outcome = await writeSummary(table);
      if (outcome.status === "withheld") {
        return {
          output: { status: "withheld", problems: outcome.problems.join("\n") },
          attempts: outcome.attempts,
        };
      }
      const { summary } = outcome;
      const picks = [...summary.highlights, ...(summary.watch === null ? [] : [summary.watch])];
      return {
        output: {
          status: "written",
          dropped: outcome.dropped.length,
          headline: describeHeadline(summary, table),
          highlights: summary.highlights.map((pick) => describePick(pick, table)).join("\n"),
          watch: summary.watch === null ? null : describePick(summary.watch, table),
          notes: [summary.headlineNote, ...picks.map((pick) => pick.note)].join("\n"),
        },
        attempts: outcome.attempts,
      };
    },
  };
}
