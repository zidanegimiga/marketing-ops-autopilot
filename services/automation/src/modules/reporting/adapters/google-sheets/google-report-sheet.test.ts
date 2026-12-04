import { describe, expect, it } from "vitest";
import { reportSheetHeader } from "../../application/report-sheet.ts";
import { sampleTable } from "../../testing/report-repository-contract.ts";
import { createGoogleReportSheet, findTab } from "./google-report-sheet.ts";
import { createGoogleSheetsClient } from "./google-sheets-client.ts";

const spreadsheetId = "1aBcD_eFgH-ijkLMNOP";
const settings = {
  spreadsheetId,
  clientEmail: "report-sheet@halden-reports.iam.gserviceaccount.com",
  timeoutMilliseconds: 15_000,
};

interface Call {
  readonly method: string;
  readonly url: string;
  readonly headers: Record<string, string>;
  readonly body: unknown;
}

function sheetsAnswering(tabs: string[], failure?: { status: number; body: unknown }) {
  const calls: Call[] = [];
  const fetchFunction = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({
      method: String(init?.method),
      url: String(url),
      headers: init?.headers as Record<string, string>,
      body: init?.body === undefined ? undefined : JSON.parse(String(init.body)),
    });
    if (failure !== undefined) {
      return new Response(JSON.stringify(failure.body), { status: failure.status });
    }
    if (init?.method === "GET") {
      const sheets = tabs.map((title, index) => ({ properties: { sheetId: index * 7, title } }));
      return new Response(JSON.stringify({ sheets }), { status: 200 });
    }
    return new Response("{}", { status: 200 });
  }) as typeof fetch;
  const client = createGoogleSheetsClient(settings, async () => "ya29.test-token", fetchFunction);
  return { calls, client, sheet: createGoogleReportSheet(client) };
}

const base = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}`;

describe("Google report sheet", () => {
  it("writes the header and every row, then clears what is left below", async () => {
    const { calls, sheet } = sheetsAnswering(["Sheet1", "Report rows"]);

    await expect(sheet.replaceRows([sampleTable])).resolves.toEqual({
      status: "written",
      rows: 3,
    });

    expect(calls.map(({ method, url }) => `${method} ${decodeURIComponent(url)}`)).toEqual([
      `GET ${base}?fields=sheets.properties(sheetId,title)`,
      `PUT ${base}/values/'Report rows'!A1:K4?valueInputOption=USER_ENTERED`,
      `POST ${base}/values/'Report rows'!A5:K:clear`,
    ]);
    expect(calls[0]?.headers.authorization).toBe("Bearer ya29.test-token");
    expect(calls[1]?.body).toMatchObject({
      range: "'Report rows'!A1:K4",
      majorDimension: "ROWS",
      values: [
        [...reportSheetHeader],
        expect.arrayContaining(["2026-11-30", "Google Ads", 57_926]),
        expect.any(Array),
        expect.arrayContaining(["Referral", 1, ""]),
      ],
    });
    expect(calls[2]?.body).toBeUndefined();
  });

  it("adds the tab when the spreadsheet does not have it yet", async () => {
    const { calls, sheet } = sheetsAnswering(["Sheet1"]);

    await sheet.replaceRows([]);

    expect(calls[1]).toMatchObject({
      method: "POST",
      url: `${base}:batchUpdate`,
      body: { requests: [{ addSheet: { properties: { title: "Report rows" } } }] },
    });
    expect(decodeURIComponent(calls[2]?.url ?? "")).toContain("'Report rows'!A1:K1");
  });

  it("finds a tab's id by its name", async () => {
    const { client } = sheetsAnswering(["Sheet1", "Report rows"]);

    await expect(findTab(client, "Report rows")).resolves.toEqual({
      sheetId: 7,
      title: "Report rows",
    });
    await expect(findTab(client, "Dashboard")).resolves.toBeUndefined();
  });

  it.each([
    [
      403,
      "permanent",
      "The service account cannot edit the spreadsheet. Share it with report-sheet@halden-reports.iam.gserviceaccount.com as an editor (The caller does not have permission)",
    ],
    [
      404,
      "permanent",
      `No spreadsheet with the id ${spreadsheetId}. Check GOOGLE_SHEETS_SPREADSHEET_ID`,
    ],
    [429, "transient", "Google Sheets answered 429: Quota exceeded"],
    [503, "transient", "Google Sheets answered 503: The service is currently unavailable."],
  ])("explains an answer of %i", async (status, kind, message) => {
    const reasons: Record<number, string> = {
      403: "The caller does not have permission",
      404: "Requested entity was not found.",
      429: "Quota exceeded",
      503: "The service is currently unavailable.",
    };
    const { sheet } = sheetsAnswering([], {
      status,
      body: { error: { code: status, message: reasons[status], status: "X" } },
    });

    await expect(sheet.replaceRows([sampleTable])).rejects.toMatchObject({ kind, message });
  });

  it("tries again later when Google Sheets is not reachable", async () => {
    const unreachable = (async () => {
      throw new TypeError("fetch failed");
    }) as typeof fetch;
    const client = createGoogleSheetsClient(settings, async () => "token", unreachable);

    await expect(createGoogleReportSheet(client).replaceRows([])).rejects.toMatchObject({
      kind: "transient",
      message: "Google Sheets is not reachable",
    });
  });
});
