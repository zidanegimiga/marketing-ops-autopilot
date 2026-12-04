import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { createExportFolderSource } from "../modules/reporting/adapters/exports/export-folder-source.ts";
import { exportFormats } from "../modules/reporting/adapters/exports/export-formats.ts";
import { channelLabels, type Measurement } from "../modules/reporting/domain/measurement.ts";
import {
  buildReportTable,
  metricDetails,
  type ReportRow,
} from "../modules/reporting/domain/report-table.ts";
import {
  lastFullWeek,
  previousWeek,
  type ReportWeek,
  weekStarting,
} from "../modules/reporting/domain/report-week.ts";

const usage = `Usage: pnpm report:table [--week <Monday, YYYY-MM-DD>] [--exports <folder>]

Reads the marketing exports for a week and the week before, and prints the
report table. Without --week it uses the last full week in TIME_ZONE; without
--exports it uses the sample exports in fixtures/marketing-exports.`;

const sampleExports = fileURLToPath(
  new URL("../../../../fixtures/marketing-exports", import.meta.url),
);

async function measure(folder: string, week: ReportWeek): Promise<Measurement[]> {
  const sources = exportFormats.map((format) => createExportFolderSource(folder, format));
  return (await Promise.all(sources.map((source) => source.measure(week)))).flat();
}

function show(row: ReportRow, value: number | null): string {
  if (value === null) {
    return "";
  }
  const unit = metricDetails[row.metric].unit;
  const number = value.toLocaleString("en-KE", { maximumFractionDigits: 1 });
  return unit === "kes" ? `KES ${number}` : unit === "percent" ? `${number}%` : number;
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      week: { type: "string" },
      exports: { type: "string", default: sampleExports },
      help: { type: "boolean" },
    },
  });
  if (values.help) {
    console.info(usage);
    return;
  }
  const timeZone = process.env.TIME_ZONE || "Africa/Nairobi";
  const week = values.week ? weekStarting(values.week) : lastFullWeek(new Date(), timeZone);
  const comparedWith = previousWeek(week);
  const table = buildReportTable({
    week,
    comparedWith,
    thisWeek: await measure(values.exports, week),
    lastWeek: await measure(values.exports, comparedWith),
  });

  console.info(`Week of ${week.start} to ${week.end}, compared with ${comparedWith.start}\n`);
  const lines = [
    ["Channel", "Metric", "This week", "Last week", "Change"],
    ...table.rows.map((row) => [
      row.channel === "all" ? "All channels" : channelLabels[row.channel],
      metricDetails[row.metric].label,
      show(row, row.thisWeek),
      show(row, row.lastWeek),
      row.changePercent === null ? "" : `${row.changePercent > 0 ? "+" : ""}${row.changePercent}%`,
    ]),
  ];
  const widths = lines[0]?.map((_, column) =>
    Math.max(...lines.map((line) => line[column]?.length ?? 0)),
  );
  for (const line of lines) {
    // Names on the left, numbers on the right.
    const cells = line.map((cell, column) =>
      column < 2 ? cell.padEnd(widths?.[column] ?? 0) : cell.padStart(widths?.[column] ?? 0),
    );
    console.info(cells.join("  "));
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
