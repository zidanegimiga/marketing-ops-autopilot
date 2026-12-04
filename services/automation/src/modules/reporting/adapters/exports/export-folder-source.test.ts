import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { StepFailure } from "../../../runs/domain/step-failure.ts";
import type { Measurement } from "../../domain/measurement.ts";
import { buildReportTable } from "../../domain/report-table.ts";
import { previousWeek, weekStarting } from "../../domain/report-week.ts";
import { createExportFolderSource } from "./export-folder-source.ts";
import { exportFormats } from "./export-formats.ts";
import { ga4TrafficAcquisition } from "./ga4-export.ts";

const fixtures = fileURLToPath(
  new URL("../../../../../../../fixtures/marketing-exports", import.meta.url),
);

async function measureAll(week = weekStarting("2026-11-30")): Promise<Measurement[]> {
  const sources = exportFormats.map((format) => createExportFolderSource(fixtures, format));
  return (await Promise.all(sources.map((source) => source.measure(week)))).flat();
}

describe("the export folder", () => {
  it("reads every sample export into one report table", async () => {
    const week = weekStarting("2026-11-30");
    const table = buildReportTable({
      week,
      comparedWith: previousWeek(week),
      thisWeek: await measureAll(week),
      lastWeek: await measureAll(previousWeek(week)),
    });

    const all = (metric: string) =>
      table.rows.find((row) => row.channel === "all" && row.metric === metric);
    expect(all("spend")?.thisWeek).toBeGreaterThan(all("spend")?.lastWeek ?? Infinity);
    expect(all("leads")).toMatchObject({ thisWeek: 37, lastWeek: 28 });
    expect(table.rows.map((row) => row.channel)).toContain("email");
  });

  it.each(["2026-11-16", "2026-11-23", "2026-11-30"])(
    "has a usable export for every platform in the week of %s",
    async (monday) => {
      await expect(measureAll(weekStarting(monday))).resolves.not.toHaveLength(0);
    },
  );

  it("fails for good, naming the file, when the week has no export", async () => {
    const source = createExportFolderSource(fixtures, ga4TrafficAcquisition);

    const failure = await source
      .measure(weekStarting("2026-12-07"))
      .catch((error: unknown) => error);

    expect(failure instanceof StepFailure && failure.kind).toBe("permanent");
    expect(String((failure as Error).message)).toMatch(
      /^No GA4 export for the week of 2026-12-07: expected .*2026-12-07\/ga4-traffic-acquisition\.csv$/,
    );
  });

  it("fails for good when an export is for another week", async () => {
    const source = createExportFolderSource(fixtures, ga4TrafficAcquisition, async () =>
      [
        "# Start date: 20261116",
        "# End date: 20261122",
        "Session primary channel group (Default Channel Group),Sessions,Key events",
      ].join("\n"),
    );

    await expect(source.measure(weekStarting("2026-11-30"))).rejects.toThrow(
      "cannot be used: it covers 2026-11-16 to 2026-11-22",
    );
  });
});
