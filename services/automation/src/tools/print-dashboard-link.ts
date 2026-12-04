import { z } from "zod";
import { createGoogleSheetsClientFor } from "../composition/report-sheet-registry.ts";
import { findTab } from "../modules/reporting/adapters/google-sheets/google-report-sheet.ts";
import { dashboardLink } from "../modules/reporting/application/dashboard-link.ts";
import { reportSheetTitle } from "../modules/reporting/application/report-sheet.ts";
import { createSystemClock } from "../shared/clock.ts";

// Prints the address that creates the Looker Studio dashboard over the report
// sheet. Open it signed in to the Google account that owns the spreadsheet.
const environmentSchema = z.object({
  GOOGLE_SERVICE_ACCOUNT_KEY_FILE: z
    .string({ error: "GOOGLE_SERVICE_ACCOUNT_KEY_FILE is not set in .env" })
    .min(1),
  GOOGLE_SHEETS_SPREADSHEET_ID: z
    .string({ error: "GOOGLE_SHEETS_SPREADSHEET_ID is not set in .env" })
    .min(1),
});

async function print(): Promise<void> {
  const environment = environmentSchema.parse(process.env);
  const client = createGoogleSheetsClientFor(
    {
      adapter: "google_sheets",
      keyFile: environment.GOOGLE_SERVICE_ACCOUNT_KEY_FILE,
      spreadsheetId: environment.GOOGLE_SHEETS_SPREADSHEET_ID,
      timeoutMilliseconds: 15_000,
    },
    { fetch, clock: createSystemClock() },
  );
  const tab = await findTab(client, reportSheetTitle);
  if (tab === undefined) {
    throw new Error(
      `The spreadsheet has no "${reportSheetTitle}" tab yet. Run a weekly report with REPORT_SHEET=google_sheets first`,
    );
  }
  console.info(
    dashboardLink({
      spreadsheetId: environment.GOOGLE_SHEETS_SPREADSHEET_ID,
      worksheetId: tab.sheetId,
    }),
  );
}

print().catch((error: unknown) => {
  const message =
    error instanceof z.ZodError
      ? error.issues.map((issue) => issue.message).join("\n")
      : error instanceof Error
        ? error.message
        : String(error);
  console.error(message);
  process.exitCode = 1;
});
