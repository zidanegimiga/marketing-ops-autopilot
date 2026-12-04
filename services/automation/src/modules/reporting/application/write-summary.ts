import { z } from "zod";
import type { GenerateStructured } from "../../models/application/generate-structured.ts";
import { classifyFailure } from "../../runs/domain/step-failure.ts";
import { describeWeek, formatChange, formatFigure } from "../domain/format-figures.ts";
import type { ReportSummary, SummaryOutcome } from "../domain/report-summary.ts";
import type { ReportRow, ReportTable } from "../domain/report-table.ts";
import { checkSummary, type SummaryProblem, withoutProblems } from "../domain/summary-check.ts";
import { type ChannelRow, reportableRows, rowWorthALook } from "../domain/worth-a-look.ts";

export type WriteSummary = (table: ReportTable) => Promise<SummaryOutcome>;

const note = z.string().trim().max(240);

const system = `You write the notes in the Monday marketing summary for Halden Roofing & Exteriors, a roofing and gutter company in Nairobi, Kenya. The owner reads it on a phone before the sales meeting.

You are given this week's figures, last week's and the change. Every figure in the summary is written in from the table, so your notes never contain digits. A positive change is a rise, a negative one a fall.

Answer with:
- "headlineNote": a short note, without digits, on what drove the change in leads for the whole business.
- "highlights": two to four rows worth knowing, each one of the rows listed under "Rows you can pick" and not the row worth a look, with a short note, without digits, on what the change means for the business. Prefer leads, cost per lead and spend.
- "watchNote", only when the table names a row worth a look: a short note, without digits, on what the owner should check about that row.

Plain, direct sentences. No greetings, no exclamation marks, no emojis. Answer with JSON only.`;

// The model picks rows from a list made for this table and writes notes; the
// figures and the row worth a look come from the table. A summary with
// problems gets one more try with them listed. After that, notes with
// problems are emptied and picks without a row are dropped. The summary is
// withheld only when no highlight is left, or when the model's answer is not
// usable JSON: the figures are posted either way. A model that cannot be
// reached fails the step, so it is tried again.
export function createWriteSummary(generateStructured: GenerateStructured): WriteSummary {
  const write = writeWith(generateStructured);
  return async (table) => {
    try {
      return await write(table);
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

function writeWith(generateStructured: GenerateStructured): WriteSummary {
  return async (table) => {
    const rows = new Map(reportableRows(table).map((row) => [rowKey(row), row]));
    const watch = rowWorthALook(table);
    const [firstKey, ...otherKeys] = [...rows.keys()];
    if (firstKey === undefined) {
      return {
        status: "withheld",
        problems: ["no channel has figures for this week and a change on last week"],
        model: "none",
        attempts: 0,
      };
    }

    const schema = answerSchema([firstKey, ...otherKeys], watch !== undefined);
    const tableText = describeTable(table);
    const ask = async (prompt: string) => {
      const { value, model } = await generateStructured({ system, prompt, schema });
      return { answer: value, summary: toSummary(value, rows, watch), model };
    };

    const first = await ask(tableText);
    const firstProblems = checkSummary(first.summary, table);
    if (firstProblems.length === 0) {
      return written(first.summary, first.model, 1, []);
    }

    const second = await ask(retryPrompt(tableText, first.answer, firstProblems));
    const secondProblems = checkSummary(second.summary, table);
    const usable = withoutProblems(second.summary, table);
    if (usable.highlights.length === 0) {
      return {
        status: "withheld",
        problems: secondProblems.map(({ message }) => message),
        model: second.model,
        attempts: 2,
      };
    }
    return written(usable, second.model, 2, secondProblems);
  };
}

function rowKey(row: ChannelRow): string {
  return `${row.channel} ${row.metric}`;
}

interface Answer {
  readonly headlineNote: string;
  readonly highlights: readonly { readonly row: string; readonly note: string }[];
  readonly watchNote?: string | undefined;
}

// The rows are a list in the schema, so a model that supports structured
// output can only pick rows this table can report. The watch note is asked
// for only when there is a row worth a look.
function answerSchema(keys: [string, ...string[]], hasWatch: boolean): z.ZodType<Answer> {
  const base = {
    headlineNote: note,
    highlights: z
      .array(z.object({ row: z.enum(keys), note }))
      .min(Math.min(2, keys.length))
      .max(4),
  };
  return hasWatch ? z.object({ ...base, watchNote: note }) : z.object(base);
}

// A row is said once: a highlight that repeats an earlier one, or the row
// worth a look, is left out.
function toSummary(
  answer: Answer,
  rows: ReadonlyMap<string, ChannelRow>,
  watch: ChannelRow | undefined,
): ReportSummary {
  const seen = new Set(watch === undefined ? [] : [rowKey(watch)]);
  return {
    headlineNote: answer.headlineNote,
    highlights: answer.highlights.flatMap(({ row, note }) => {
      const picked = rows.get(row);
      if (picked === undefined || seen.has(row)) {
        return [];
      }
      seen.add(row);
      return [{ channel: picked.channel, metric: picked.metric, note }];
    }),
    watch:
      watch === undefined
        ? null
        : { channel: watch.channel, metric: watch.metric, note: answer.watchNote ?? "" },
  };
}

function written(
  summary: ReportSummary,
  model: string,
  attempts: number,
  problems: readonly SummaryProblem[],
): SummaryOutcome {
  return {
    status: "written",
    summary,
    model,
    attempts,
    dropped: problems.map(({ message }) => message),
  };
}

// The table as the model sees it: the totals for context, the rows it can
// pick by their names, and the row worth a look when there is one.
export function describeTable(table: ReportTable): string {
  const figures = (row: ReportRow) =>
    [
      formatFigure(row.metric, row.thisWeek),
      formatFigure(row.metric, row.lastWeek),
      formatChange(row.changePercent),
    ].join(" | ");
  const totals = table.rows.filter((row) => row.channel === "all");
  const watch = rowWorthALook(table);
  return [
    `This week: ${describeWeek(table.week)}. Last week: ${describeWeek(table.comparedWith)}.`,
    "",
    "Whole business:",
    "Metric | This week | Last week | Change",
    ...totals.map((row) => `${row.metric} | ${figures(row)}`),
    "",
    "Rows you can pick:",
    "Row | This week | Last week | Change",
    ...reportableRows(table).map((row) => `${rowKey(row)} | ${figures(row)}`),
    "",
    watch === undefined
      ? "Worth a look: none this week, so leave out watchNote."
      : `Worth a look: ${rowKey(watch)}. Write watchNote about it.`,
  ].join("\n");
}

function retryPrompt(
  tableText: string,
  earlier: Answer,
  problems: readonly SummaryProblem[],
): string {
  return [
    tableText,
    "",
    `Your last answer was: ${JSON.stringify(earlier)}`,
    "It had these problems:",
    ...problems.map(({ message }) => `- ${message}`),
    "Answer again without them.",
  ].join("\n");
}
