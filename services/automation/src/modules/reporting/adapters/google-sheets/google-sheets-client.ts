import { z } from "zod";
import { permanentFailure, transientFailure } from "../../../runs/domain/step-failure.ts";
import type { GetAccessToken } from "./google-access-token.ts";

export interface GoogleSheetsSettings {
  readonly spreadsheetId: string;
  // Named in the message when the spreadsheet is not shared with it.
  readonly clientEmail: string;
  readonly timeoutMilliseconds: number;
}

export interface GoogleSheetsClient {
  // A path under the spreadsheet, such as "?fields=..." or "/values/A1:clear".
  request(method: "GET" | "POST" | "PUT", path: string, body?: unknown): Promise<unknown>;
}

export const sheetsScope = "https://www.googleapis.com/auth/spreadsheets";

const errorSchema = z.object({ error: z.object({ message: z.string() }) });

// Calls to one spreadsheet. The access token travels in the Authorization
// header and never appears in an error message.
export function createGoogleSheetsClient(
  settings: GoogleSheetsSettings,
  getAccessToken: GetAccessToken,
  fetchFunction: typeof fetch,
): GoogleSheetsClient {
  const base = `https://sheets.googleapis.com/v4/spreadsheets/${settings.spreadsheetId}`;
  return {
    async request(method, path, body) {
      const token = await getAccessToken();
      let response: Response;
      try {
        response = await fetchFunction(`${base}${path}`, {
          method,
          headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
          signal: AbortSignal.timeout(settings.timeoutMilliseconds),
        });
      } catch (error) {
        if (error instanceof DOMException && error.name === "TimeoutError") {
          throw transientFailure(
            `Google Sheets did not answer within ${settings.timeoutMilliseconds / 1000} seconds`,
            error,
          );
        }
        throw transientFailure("Google Sheets is not reachable", error);
      }
      const responseBody: unknown = await response.json().catch(() => undefined);
      if (response.ok) {
        return responseBody;
      }
      throw describeFailure(response.status, responseBody, settings);
    },
  };
}

function describeFailure(status: number, body: unknown, settings: GoogleSheetsSettings): Error {
  const parsed = errorSchema.safeParse(body);
  const detail = parsed.success ? parsed.data.error.message : `status ${status}`;
  if (status === 403) {
    return permanentFailure(
      `The service account cannot edit the spreadsheet. Share it with ${settings.clientEmail} as an editor (${detail})`,
    );
  }
  if (status === 404) {
    return permanentFailure(
      `No spreadsheet with the id ${settings.spreadsheetId}. Check GOOGLE_SHEETS_SPREADSHEET_ID`,
    );
  }
  const message = `Google Sheets answered ${status}: ${detail}`;
  return status === 429 || status >= 500 ? transientFailure(message) : permanentFailure(message);
}
