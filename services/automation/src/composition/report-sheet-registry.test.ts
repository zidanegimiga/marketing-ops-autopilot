import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { testKeyFile } from "../modules/reporting/adapters/google-sheets/testing/test-service-account.ts";
import { createSystemClock } from "../shared/clock.ts";
import { createReportSheet } from "./report-sheet-registry.ts";

const clock = createSystemClock();

describe("report sheet registry", () => {
  let folder: string;

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), "report-sheet-"));
  });

  afterEach(() => {
    rmSync(folder, { recursive: true, force: true });
  });

  function googleSheets(keyFile: string) {
    return {
      adapter: "google_sheets",
      keyFile,
      spreadsheetId: "1aBcD_eFgH-ijkLMNOP",
      timeoutMilliseconds: 15_000,
    } as const;
  }

  it("skips the sheet when none is configured", async () => {
    const sheet = createReportSheet({ adapter: "none" }, { fetch, clock });

    await expect(sheet.replaceRows([])).resolves.toEqual({
      status: "skipped",
      reason: "REPORT_SHEET is none",
    });
  });

  it("signs in to Google with the key file before writing to the sheet", async () => {
    const keyFile = join(folder, "report.json");
    writeFileSync(keyFile, testKeyFile());
    const urls: string[] = [];
    const recordingFetch = (async (url: string | URL | Request) => {
      urls.push(String(url));
      return new Response(JSON.stringify({ access_token: "token", expires_in: 3600 }));
    }) as typeof fetch;

    const sheet = createReportSheet(googleSheets(keyFile), { fetch: recordingFetch, clock });
    await sheet.replaceRows([]).catch(() => undefined);

    expect(urls.slice(0, 2)).toEqual([
      "https://oauth2.googleapis.com/token",
      expect.stringContaining("https://sheets.googleapis.com/v4/spreadsheets/1aBcD_eFgH-ijkLMNOP"),
    ]);
  });

  it("stops at start-up when the key file cannot be read", () => {
    expect(() =>
      createReportSheet(googleSheets(join(folder, "missing.json")), { fetch, clock }),
    ).toThrow("Cannot read the Google service account key file");
  });
});
