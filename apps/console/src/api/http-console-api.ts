import type { z } from "zod/mini";
import {
  type ConsoleApi,
  ConsoleApiError,
  resendAnswerSchema,
  runDetailSchema,
  runPageSchema,
  UnauthorizedError,
  weekSummarySchema,
} from "./console-api.ts";

export interface HttpConsoleApiOptions {
  readonly token: string;
  readonly fetch?: typeof fetch;
  // Empty in the browser: the console's own server proxies /api.
  readonly baseUrl?: string;
}

export function createHttpConsoleApi({
  token,
  fetch: fetchFunction = (input, init) => globalThis.fetch(input, init),
  baseUrl = "",
}: HttpConsoleApiOptions): ConsoleApi {
  async function call<Schema extends z.ZodMiniType>(
    path: string,
    schema: Schema,
    method: "GET" | "POST" = "GET",
  ): Promise<z.output<Schema>> {
    const response = await fetchFunction(`${baseUrl}/api/console${path}`, {
      method,
      headers: { authorization: `Bearer ${token}`, accept: "application/json" },
    });
    if (response.status === 401) {
      throw new UnauthorizedError();
    }
    const body: unknown = await response.json().catch(() => undefined);
    if (!response.ok) {
      throw new ConsoleApiError(response.status, readErrorCode(body));
    }
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      throw new ConsoleApiError(response.status, "unexpected_answer");
    }
    return parsed.data;
  }

  return {
    listRuns({ status, workflow, before, limit }) {
      const query = new URLSearchParams();
      for (const [name, value] of Object.entries({ status, workflow, before, limit })) {
        if (value !== undefined) {
          query.set(name, String(value));
        }
      }
      const text = query.toString();
      return call(`/runs${text === "" ? "" : `?${text}`}`, runPageSchema);
    },
    getRun: (runId) => call(`/runs/${encodeURIComponent(runId)}`, runDetailSchema),
    async resendRun(runId) {
      await call(`/runs/${encodeURIComponent(runId)}/resend`, resendAnswerSchema, "POST");
    },
    getSummary: () => call("/summary", weekSummarySchema),
  };
}

function readErrorCode(body: unknown): string {
  return typeof body === "object" &&
    body !== null &&
    "error" in body &&
    typeof body.error === "string"
    ? body.error
    : "no_error_code";
}
