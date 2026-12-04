import { verify } from "node:crypto";
import { describe, expect, it } from "vitest";
import { StepFailure } from "../../../runs/domain/step-failure.ts";
import { createGoogleAccessToken, googleTokenUrl } from "./google-access-token.ts";
import { testServiceAccount, testServiceAccountPublicKey } from "./testing/test-service-account.ts";

const scope = "https://www.googleapis.com/auth/spreadsheets";
const now = new Date("2026-12-07T04:00:00.000Z");

function googleAnswering(...answers: Array<{ status: number; body: unknown }>) {
  const calls: Array<{ url: string; headers: Record<string, string>; body: string }> = [];
  const fetchFunction = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({
      url: String(url),
      headers: init?.headers as Record<string, string>,
      body: String(init?.body),
    });
    const answer = answers[Math.min(calls.length - 1, answers.length - 1)];
    return new Response(JSON.stringify(answer?.body), { status: answer?.status ?? 500 });
  }) as typeof fetch;
  return { calls, fetchFunction };
}

function tokenAt(time: Date, fetchFunction: typeof fetch) {
  return createGoogleAccessToken(
    testServiceAccount,
    { scope, timeoutMilliseconds: 15_000, clock: { now: () => time } },
    fetchFunction,
  );
}

function decode(part: string | undefined): unknown {
  return JSON.parse(Buffer.from(part ?? "", "base64url").toString());
}

describe("Google access token", () => {
  it("exchanges a JWT signed with the service account key for an access token", async () => {
    const { calls, fetchFunction } = googleAnswering({
      status: 200,
      body: { access_token: "ya29.test-token", expires_in: 3599, token_type: "Bearer" },
    });

    await expect(tokenAt(now, fetchFunction)()).resolves.toBe("ya29.test-token");

    expect(calls[0]?.url).toBe(googleTokenUrl);
    expect(calls[0]?.headers).toEqual({ "content-type": "application/x-www-form-urlencoded" });
    const form = new URLSearchParams(calls[0]?.body);
    expect(form.get("grant_type")).toBe("urn:ietf:params:oauth:grant-type:jwt-bearer");
    const [header, claims, signature] = (form.get("assertion") ?? "").split(".");
    expect(decode(header)).toEqual({ alg: "RS256", typ: "JWT" });
    expect(decode(claims)).toEqual({
      iss: testServiceAccount.clientEmail,
      scope,
      aud: googleTokenUrl,
      iat: now.getTime() / 1000,
      exp: now.getTime() / 1000 + 3600,
    });
    expect(
      verify(
        "sha256",
        Buffer.from(`${header}.${claims}`),
        testServiceAccountPublicKey,
        Buffer.from(signature ?? "", "base64url"),
      ),
    ).toBe(true);
  });

  it("reuses the token until a minute before it runs out", async () => {
    const { calls, fetchFunction } = googleAnswering(
      { status: 200, body: { access_token: "first", expires_in: 3600 } },
      { status: 200, body: { access_token: "second", expires_in: 3600 } },
    );
    let time = now;
    const getToken = createGoogleAccessToken(
      testServiceAccount,
      { scope, timeoutMilliseconds: 15_000, clock: { now: () => time } },
      fetchFunction,
    );

    await getToken();
    time = new Date(now.getTime() + 58 * 60_000);
    await expect(getToken()).resolves.toBe("first");
    time = new Date(now.getTime() + 59 * 60_000);
    await expect(getToken()).resolves.toBe("second");
    expect(calls).toHaveLength(2);
  });

  it("refuses for good a key Google does not accept, without showing the key", async () => {
    const { fetchFunction } = googleAnswering({
      status: 400,
      body: { error: "invalid_grant", error_description: "Invalid JWT Signature." },
    });

    const failure = await tokenAt(now, fetchFunction)().catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(StepFailure);
    expect(failure).toMatchObject({
      kind: "permanent",
      message:
        "Google refused the service account key (Invalid JWT Signature). Check GOOGLE_SERVICE_ACCOUNT_KEY_FILE",
    });
    expect(String((failure as Error).message)).not.toContain("PRIVATE KEY");
  });

  it("tries again later when Google sign-in is down or not reachable", async () => {
    const down = googleAnswering({ status: 503, body: {} });
    const unreachable = (async () => {
      throw new TypeError("fetch failed");
    }) as typeof fetch;

    await expect(tokenAt(now, down.fetchFunction)()).rejects.toMatchObject({ kind: "transient" });
    await expect(tokenAt(now, unreachable)()).rejects.toMatchObject({
      kind: "transient",
      message: "Google sign-in is not reachable",
    });
  });
});
