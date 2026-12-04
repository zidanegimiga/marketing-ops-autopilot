import { describeRow } from "./format-figures.ts";
import type { ReportSummary, SummaryPick } from "./report-summary.ts";
import type { ReportRow, ReportTable } from "./report-table.ts";

// Each problem names where it is, so the model can be told what to fix.
export interface SummaryProblem {
  readonly where: "headline" | "watch" | `highlight ${number}`;
  readonly kind: "digits" | "no_such_row" | "direction";
  readonly message: string;
}

// A note must have no digits: figures are written from the table. A pick must
// name a row in the table that has a change to report. A note that plainly
// says the figure went one way must agree with the table.
export function checkSummary(summary: ReportSummary, table: ReportTable): SummaryProblem[] {
  const problems: SummaryProblem[] = [];
  if (/\d/.test(summary.headlineNote)) {
    problems.push(digits("headline"));
  }
  const leads = table.rows.find((row) => row.channel === "all" && row.metric === "leads");
  if (leads !== undefined && contradicts(summary.headlineNote, leads)) {
    problems.push(direction("headline", "leads for the whole business", leads));
  }
  summary.highlights.forEach((pick, index) => {
    problems.push(...checkPick(pick, table, `highlight ${index + 1}`));
  });
  if (summary.watch !== null) {
    problems.push(...checkPick(summary.watch, table, "watch"));
  }
  return problems;
}

// After the last try: notes with problems are emptied and picks without a
// row are left out, so what remains is safe to post.
export function withoutProblems(summary: ReportSummary, table: ReportTable): ReportSummary {
  const usable = (pick: SummaryPick) => rowFor(pick, table) !== undefined;
  const cleaned = (pick: SummaryPick) => {
    const row = rowFor(pick, table);
    const wrong = /\d/.test(pick.note) || (row !== undefined && contradicts(pick.note, row));
    return wrong ? { ...pick, note: "" } : pick;
  };
  const leads = table.rows.find((row) => row.channel === "all" && row.metric === "leads");
  const headlineWrong =
    /\d/.test(summary.headlineNote) ||
    (leads !== undefined && contradicts(summary.headlineNote, leads));
  return {
    headlineNote: headlineWrong ? "" : summary.headlineNote,
    highlights: summary.highlights.filter(usable).map(cleaned),
    watch: summary.watch !== null && usable(summary.watch) ? cleaned(summary.watch) : null,
  };
}

export function rowFor(pick: SummaryPick, table: ReportTable) {
  return table.rows.find(
    (row) =>
      row.channel === pick.channel &&
      row.metric === pick.metric &&
      row.thisWeek !== null &&
      row.changePercent !== null,
  );
}

function checkPick(
  pick: SummaryPick,
  table: ReportTable,
  where: SummaryProblem["where"],
): SummaryProblem[] {
  const problems: SummaryProblem[] = [];
  const subject = describeRow(pick.channel, pick.metric);
  const row = rowFor(pick, table);
  if (row === undefined) {
    problems.push({
      where,
      kind: "no_such_row",
      message: `${where} picks ${subject}, which has no figures this week and last week in the table`,
    });
  }
  if (/\d/.test(pick.note)) {
    problems.push(digits(where));
  }
  if (row !== undefined && contradicts(pick.note, row)) {
    problems.push(direction(where, subject, row));
  }
  return problems;
}

const rises =
  /\b(rise|rises|rose|risen|rising|increase|increases|increased|increasing|grew|grow|grows|growing|higher|up|gain|gains|gained|jump|jumped|climb|climbed)\b/i;
const falls =
  /\b(fall|falls|fell|fallen|falling|drop|drops|dropped|decrease|decreases|decreased|decreasing|decline|declines|declined|declining|lower|down|dip|dipped|slip|slipped)\b/i;

// Only a note that speaks of one direction is judged. A note that names both,
// or neither, is left alone: words cannot be checked further than that.
function contradicts(note: string, row: ReportRow): boolean {
  if (row.changePercent === null || row.changePercent === 0) {
    return false;
  }
  const saysRise = rises.test(note);
  const saysFall = falls.test(note);
  return row.changePercent > 0 ? saysFall && !saysRise : saysRise && !saysFall;
}

function direction(
  where: SummaryProblem["where"],
  subject: string,
  row: ReportRow,
): SummaryProblem {
  const went = (row.changePercent ?? 0) > 0 ? "rose" : "fell";
  return {
    where,
    kind: "direction",
    message: `the ${where} note does not match the table: ${subject} ${went} this week`,
  };
}

function digits(where: SummaryProblem["where"]): SummaryProblem {
  return {
    where,
    kind: "digits",
    message: `the ${where} note has digits; figures are added from the table`,
  };
}
