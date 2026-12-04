import { z } from "zod";
import { permanentFailure, transientFailure } from "../../../runs/domain/step-failure.ts";

export interface HubspotSettings {
  readonly accessToken: string;
  readonly timeoutMilliseconds: number;
}

export interface HubspotResponse {
  readonly status: number;
  readonly body: unknown;
}

export interface HubspotClient {
  // Resolves for 2xx answers and for the statuses listed in `accept`; every
  // other answer becomes a classified step failure.
  request(
    method: "GET" | "POST" | "PATCH",
    path: string,
    body?: unknown,
    accept?: readonly number[],
  ): Promise<HubspotResponse>;
}

const baseUrl = "https://api.hubapi.com";

const errorBodySchema = z.object({ message: z.string() });
const invalidPropertiesSchema = z.array(z.object({ message: z.string() }));

// Shared by the CRM adapter and the setup command. The token travels in the
// Authorization header and never appears in an error message.
export function createHubspotClient(
  settings: HubspotSettings,
  fetchFunction: typeof fetch,
): HubspotClient {
  return {
    async request(method, path, body, accept = []) {
      let response: Response;
      try {
        response = await fetchFunction(`${baseUrl}${path}`, {
          method,
          headers: {
            authorization: `Bearer ${settings.accessToken}`,
            "content-type": "application/json",
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
          signal: AbortSignal.timeout(settings.timeoutMilliseconds),
        });
      } catch (error) {
        if (error instanceof DOMException && error.name === "TimeoutError") {
          throw transientFailure(
            `HubSpot did not answer within ${settings.timeoutMilliseconds / 1000} seconds`,
            error,
          );
        }
        throw transientFailure("HubSpot is not reachable", error);
      }

      const responseBody: unknown = await response.json().catch(() => undefined);
      if (response.ok || accept.includes(response.status)) {
        return { status: response.status, body: responseBody };
      }
      throw describeFailure(response, responseBody);
    },
  };
}

function describeFailure(response: Response, body: unknown): Error {
  const parsed = errorBodySchema.safeParse(body);
  const detail = parsed.success ? readableMessage(parsed.data.message) : response.statusText;

  if (response.status === 401) {
    return permanentFailure("HubSpot rejected the access token. Check HUBSPOT_ACCESS_TOKEN");
  }
  if (response.status === 403) {
    return permanentFailure(
      `HubSpot refused the request, the private app may be missing a scope: ${detail}`,
    );
  }
  const message = `HubSpot answered ${response.status}: ${detail}`;
  return response.status === 429 || response.status >= 500
    ? transientFailure(message)
    : permanentFailure(message);
}

// Validation errors arrive as "Property values were not valid: [JSON]". The
// messages inside say which property failed, which is what the run log needs.
function readableMessage(message: string): string {
  const prefix = "Property values were not valid: ";
  if (!message.startsWith(prefix)) {
    return message;
  }
  try {
    const parsed = invalidPropertiesSchema.safeParse(JSON.parse(message.slice(prefix.length)));
    return parsed.success ? parsed.data.map((problem) => problem.message).join("; ") : message;
  } catch {
    return message;
  }
}
