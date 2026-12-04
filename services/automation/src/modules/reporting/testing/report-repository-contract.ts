import { beforeEach, describe, expect, it } from "vitest";
import { ReportNotFoundError, type ReportRepository } from "../application/report-repository.ts";
import type { SummaryOutcome } from "../domain/report-summary.ts";
import type { ReportTable } from "../domain/report-table.ts";

export const sampleTable: ReportTable = {
  week: { start: "2026-11-30", end: "2026-12-06" },
  comparedWith: { start: "2026-11-23", end: "2026-11-29" },
  rows: [
    {
      channel: "google_ads",
      metric: "spend",
      thisWeek: 57_926,
      lastWeek: 51_403,
      changePercent: 12.7,
    },
    { channel: "email", metric: "open_rate", thisWeek: 35.5, lastWeek: 36, changePercent: -1.4 },
    { channel: "referral", metric: "leads", thisWeek: 1, lastWeek: null, changePercent: null },
  ],
};

export const sampleSummary: SummaryOutcome = {
  status: "written",
  summary: {
    headlineNote: "Storm searches picked up.",
    highlights: [{ channel: "google_ads", metric: "spend", note: "More went on storm ads." }],
    watch: null,
  },
  model: "scripted-model",
  attempts: 1,
  dropped: [],
};

const savedAt = new Date("2026-12-07T04:00:05.000Z");

export function describeReportRepositoryContract(
  adapterName: string,
  createRepository: () => Promise<ReportRepository>,
): void {
  describe(`${adapterName} report repository`, () => {
    let repository: ReportRepository;

    beforeEach(async () => {
      repository = await createRepository();
    });

    it("keeps the table with its rows in order, figures and dates unchanged", async () => {
      await repository.saveTable(sampleTable, "run-1", savedAt);

      await expect(repository.find("2026-11-30")).resolves.toEqual({
        table: sampleTable,
        summary: null,
        runId: "run-1",
        savedAt,
      });
      await expect(repository.find("2026-11-23")).resolves.toBeUndefined();
    });

    it("adds the summary to the week's report", async () => {
      await repository.saveTable(sampleTable, "run-1", savedAt);

      await repository.saveSummary("2026-11-30", sampleSummary);

      await expect(repository.find("2026-11-30")).resolves.toMatchObject({
        summary: sampleSummary,
      });
    });

    it("replaces the week's report when it is saved again, summary included", async () => {
      await repository.saveTable(sampleTable, "run-1", savedAt);
      await repository.saveSummary("2026-11-30", sampleSummary);
      const corrected: ReportTable = { ...sampleTable, rows: sampleTable.rows.slice(0, 1) };

      await repository.saveTable(corrected, "run-2", savedAt);

      await expect(repository.find("2026-11-30")).resolves.toEqual({
        table: corrected,
        summary: null,
        runId: "run-2",
        savedAt,
      });
    });

    it("lists every table, oldest week first, with rows in their order", async () => {
      const earlier: ReportTable = {
        week: { start: "2026-11-23", end: "2026-11-29" },
        comparedWith: { start: "2026-11-16", end: "2026-11-22" },
        rows: [...sampleTable.rows].reverse(),
      };
      await repository.saveTable(sampleTable, "run-2", savedAt);
      await repository.saveTable(earlier, "run-1", savedAt);

      await expect(repository.listTables()).resolves.toEqual([earlier, sampleTable]);
    });

    it("lists nothing before the first report", async () => {
      await expect(repository.listTables()).resolves.toEqual([]);
    });

    it("refuses a summary for a week with no report", async () => {
      await expect(repository.saveSummary("2026-11-30", sampleSummary)).rejects.toBeInstanceOf(
        ReportNotFoundError,
      );
    });
  });
}
