import { describe, expect, it } from "vitest";
import { readCsvTable } from "./csv-table.ts";

const report = [
  "Campaign performance",
  '"November 23, 2026 - November 29, 2026"',
  "Campaign,Clicks,Cost",
  'Storm repairs,"1,204","45,210.50"',
  "Gutters,--,0",
  "",
].join("\n");

describe("readCsvTable", () => {
  it("skips title lines, finds the header and reads quoted numbers", () => {
    const table = readCsvTable(report, ["Campaign", "Cost"]);

    expect(table.preamble).toEqual([
      ["Campaign performance"],
      ["November 23, 2026 - November 29, 2026"],
    ]);
    expect(
      table.rows.map((row) => [row.text("Campaign"), row.number("Clicks"), row.number("Cost")]),
    ).toEqual([
      ["Storm repairs", 1204, 45_210.5],
      ["Gutters", 0, 0],
    ]);
  });

  it("ignores comment lines", () => {
    const table = readCsvTable("# Start date: 20261123\nChannel,Sessions\nDirect,12\n", [
      "Sessions",
    ]);

    expect(table.preamble).toEqual([]);
    expect(table.rows[0]?.number("Sessions")).toBe(12);
  });

  it("names the line and column of a value that is not a number", () => {
    const table = readCsvTable("Campaign,Cost\nStorm repairs,KES 400\n", ["Cost"]);

    expect(() => table.rows[0]?.number("Cost")).toThrow(
      'line 2: "Cost" is "KES 400", not a number',
    );
  });

  it("names the columns it could not find", () => {
    expect(() => readCsvTable("Campaign,Spend\n", ["Campaign", "Cost"])).toThrow(
      "no header row with the columns Campaign, Cost",
    );
  });
});
