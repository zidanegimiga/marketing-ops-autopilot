// Looker Studio's Linking API: opening this address creates a report in the
// signed-in account, already connected to the sheet. With no template it
// starts from Looker Studio's default report, which the charts then replace.
export const lookerStudioCreateUrl = "https://datastudio.google.com/reporting/create";

export interface DashboardLinkInput {
  readonly spreadsheetId: string;
  // The tab's sheet id, as the Sheets API gives it.
  readonly worksheetId: number;
}

export function dashboardLink({ spreadsheetId, worksheetId }: DashboardLinkInput): string {
  const parameters = new URLSearchParams({
    "c.mode": "edit",
    "r.reportName": "Halden weekly marketing",
    "ds.connector": "googleSheets",
    "ds.spreadsheetId": spreadsheetId,
    "ds.worksheetId": String(worksheetId),
    "ds.hasHeader": "true",
    "ds.datasourceName": "Halden report rows",
  });
  return `${lookerStudioCreateUrl}?${parameters.toString()}`;
}
