import { describe, expect, it } from "vitest";
import { dashboardLink } from "./dashboard-link.ts";

describe("dashboardLink", () => {
  it("opens a new Looker Studio report connected to the report rows tab", () => {
    const link = new URL(dashboardLink({ spreadsheetId: "1aBcD_eFgH-ijkLMNOP", worksheetId: 7 }));

    expect(`${link.origin}${link.pathname}`).toBe("https://datastudio.google.com/reporting/create");
    expect(Object.fromEntries(link.searchParams)).toEqual({
      "c.mode": "edit",
      "r.reportName": "Halden weekly marketing",
      "ds.connector": "googleSheets",
      "ds.spreadsheetId": "1aBcD_eFgH-ijkLMNOP",
      "ds.worksheetId": "7",
      "ds.hasHeader": "true",
      "ds.datasourceName": "Halden report rows",
    });
  });
});
