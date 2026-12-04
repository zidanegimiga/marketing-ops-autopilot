import { z } from "zod";
import {
  type ReportSheet,
  reportSheetHeader,
  reportSheetRows,
  reportSheetTitle,
} from "../../application/report-sheet.ts";
import type { GoogleSheetsClient } from "./google-sheets-client.ts";

const spreadsheetSchema = z.object({
  sheets: z
    .array(z.object({ properties: z.object({ sheetId: z.number(), title: z.string() }) }))
    .default([]),
});

export interface SheetTab {
  readonly sheetId: number;
  readonly title: string;
}

// Writes every report row to the "Report rows" tab: the rows first, then a
// clear of whatever is left below them, so the tab is never empty while a
// dashboard reads it. The tab is added when it is missing.
export function createGoogleReportSheet(client: GoogleSheetsClient): ReportSheet {
  return {
    async replaceRows(tables) {
      if ((await findTab(client, reportSheetTitle)) === undefined) {
        await client.request("POST", ":batchUpdate", {
          requests: [{ addSheet: { properties: { title: reportSheetTitle } } }],
        });
      }
      const rows = reportSheetRows(tables);
      const values = [[...reportSheetHeader], ...rows];
      const lastColumn = String.fromCharCode("A".charCodeAt(0) + reportSheetHeader.length - 1);
      const written = `${quoted(reportSheetTitle)}!A1:${lastColumn}${values.length}`;
      // Entered as if typed, so the week columns become dates in the sheet.
      await client.request(
        "PUT",
        `/values/${encodeURIComponent(written)}?valueInputOption=USER_ENTERED`,
        {
          range: written,
          majorDimension: "ROWS",
          values,
        },
      );
      const leftOver = `${quoted(reportSheetTitle)}!A${values.length + 1}:${lastColumn}`;
      await client.request("POST", `/values/${encodeURIComponent(leftOver)}:clear`);
      return { status: "written", rows: rows.length };
    },
  };
}

// Also used to point Looker Studio at the tab.
export async function findTab(
  client: GoogleSheetsClient,
  title: string,
): Promise<SheetTab | undefined> {
  const answer = spreadsheetSchema.parse(
    await client.request(
      "GET",
      `?fields=${encodeURIComponent("sheets.properties(sheetId,title)")}`,
    ),
  );
  return answer.sheets.map((sheet) => sheet.properties).find((tab) => tab.title === title);
}

function quoted(title: string): string {
  return `'${title.replaceAll("'", "''")}'`;
}
