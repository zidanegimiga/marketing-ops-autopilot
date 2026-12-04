import { describe, expect, it } from "vitest";
import { StepFailure } from "../../../runs/domain/step-failure.ts";
import { createHubspotClient } from "./hubspot-client.ts";

const settings = { accessToken: "test-hubspot-token", timeoutMilliseconds: 15_000 };

function clientAnswering(answer: () => Response) {
  return createHubspotClient(settings, (async () => answer()) as typeof fetch);
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status });
}

async function failureOf(promise: Promise<unknown>): Promise<StepFailure> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof StepFailure) {
      return error;
    }
    throw error;
  }
  throw new Error("Expected a StepFailure");
}

describe("HubSpot client", () => {
  it("returns statuses the caller accepts", async () => {
    const client = clientAnswering(() => jsonResponse(409, { message: "exists" }));

    expect(await client.request("POST", "/x", {}, [409])).toEqual({
      status: 409,
      body: { message: "exists" },
    });
  });

  it.each([
    [429, "transient"],
    [502, "transient"],
    [400, "permanent"],
    [404, "permanent"],
  ] as const)("treats status %i as %s", async (status, kind) => {
    const client = clientAnswering(() => jsonResponse(status, { message: "something" }));

    expect(await failureOf(client.request("GET", "/x"))).toMatchObject({
      kind,
      message: `HubSpot answered ${status}: something`,
    });
  });

  it("names the setting to check when the token is rejected, without repeating it", async () => {
    const client = clientAnswering(() => jsonResponse(401, { message: "Authentication failed" }));

    const failure = await failureOf(client.request("GET", "/x"));

    expect(failure).toMatchObject({ kind: "permanent" });
    expect(failure.message).toContain("HUBSPOT_ACCESS_TOKEN");
    expect(failure.message).not.toContain(settings.accessToken);
  });

  it("points at scopes when HubSpot refuses the request", async () => {
    const client = clientAnswering(() =>
      jsonResponse(403, { message: "This app hasn't been granted all required scopes" }),
    );

    expect((await failureOf(client.request("GET", "/x"))).message).toContain("missing a scope");
  });

  it("treats a network error as transient", async () => {
    const client = createHubspotClient(settings, (async () => {
      throw new TypeError("fetch failed");
    }) as typeof fetch);

    expect(await failureOf(client.request("GET", "/x"))).toMatchObject({
      kind: "transient",
      message: "HubSpot is not reachable",
    });
  });
});
