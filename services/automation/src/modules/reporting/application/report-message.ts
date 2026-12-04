import type { TeamMessage, TeamMessageField } from "../../team-chat/application/team-chat.ts";
import { describeWeek, formatChange, formatFigure } from "../domain/format-figures.ts";
import { type Channel, channelLabels, channels } from "../domain/measurement.ts";
import type { SummaryOutcome } from "../domain/report-summary.ts";
import type {
  ReportChannel,
  ReportMetric,
  ReportRow,
  ReportTable,
} from "../domain/report-table.ts";
import { describeHeadline, describePick } from "../domain/summary-text.ts";

const headlineFields: readonly (readonly [ReportMetric, string])[] = [
  ["leads", "Leads"],
  ["cost_per_lead", "Cost per lead"],
  ["spend", "Ad spend"],
  ["sessions", "Website sessions"],
];

// The Monday message: the figures that matter most, the written summary, then
// leads and spend by channel. Everything comes from the same table.
export function buildReportMessage(table: ReportTable, outcome: SummaryOutcome): TeamMessage {
  const week = describeWeek(table.week);
  const leads = find(table, "all", "leads");
  return {
    summary:
      outcome.status === "written"
        ? describeHeadline(outcome.summary, table)
        : `Weekly marketing report: ${formatFigure("leads", leads?.thisWeek ?? null)} leads`,
    headline: `Weekly marketing report, ${week}`,
    fields: headlineFields.flatMap(([metric, label]): TeamMessageField[] => {
      const row = find(table, "all", metric);
      return row === undefined ? [] : [{ label, value: describe(row) }];
    }),
    sections: [...summarySections(table, outcome), byChannel(table)],
    links: [],
  };
}

function describe(row: ReportRow): string {
  return `${formatFigure(row.metric, row.thisWeek)} (${formatChange(row.changePercent)})`;
}

function summarySections(table: ReportTable, outcome: SummaryOutcome): TeamMessage["sections"] {
  if (outcome.status === "withheld") {
    return [
      {
        title: "Summary left out",
        text: "The written summary did not pass its checks against the table, so only the figures are posted. They are complete.",
      },
    ];
  }
  const { highlights, watch } = outcome.summary;
  return [
    { text: describeHeadline(outcome.summary, table) },
    {
      title: "Highlights",
      text: highlights.map((pick) => `- ${describePick(pick, table)}`).join("\n"),
    },
    ...(watch === null ? [] : [{ title: "Worth a look", text: describePick(watch, table) }]),
  ];
}

// Channels with leads or spend this week, in the business's own order.
function byChannel(table: ReportTable): TeamMessage["sections"][number] {
  const rows = channels
    .filter((channel) => find(table, channel, "leads") || find(table, channel, "spend"))
    .map((channel: Channel) => [
      channelLabels[channel],
      figure(table, channel, "leads"),
      change(table, channel, "leads"),
      figure(table, channel, "spend"),
      figure(table, channel, "cost_per_lead"),
    ]);
  const lines = [["Channel", "Leads", "Change", "Spend", "Per lead"], ...rows];
  const widths = [0, 1, 2, 3, 4].map((column) =>
    Math.max(...lines.map((line) => line[column]?.length ?? 0)),
  );
  return {
    title: "By channel",
    preformatted: true,
    text: lines
      .map((line) =>
        line
          .map((cell, column) =>
            column === 0 ? cell.padEnd(widths[column] ?? 0) : cell.padStart(widths[column] ?? 0),
          )
          .join("  ")
          .trimEnd(),
      )
      .join("\n"),
  };
}

function find(table: ReportTable, channel: ReportChannel, metric: ReportMetric) {
  return table.rows.find((row) => row.channel === channel && row.metric === metric);
}

function figure(table: ReportTable, channel: Channel, metric: ReportMetric): string {
  const row = find(table, channel, metric);
  return row === undefined || row.thisWeek === null ? "" : formatFigure(metric, row.thisWeek);
}

function change(table: ReportTable, channel: Channel, metric: ReportMetric): string {
  const row = find(table, channel, metric);
  return row === undefined || row.changePercent === null ? "" : formatChange(row.changePercent);
}
