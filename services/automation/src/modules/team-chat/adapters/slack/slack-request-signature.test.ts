import { describe, expect, it } from "vitest";
import { signSlackRequest, verifySlackSignature } from "./slack-request-signature.ts";

const secret = "test-slack-signing-secret";
const now = new Date("2026-12-07T15:00:00.000Z");
const rawBody = Buffer.from("payload=%7B%7D");

function check(overrides: Partial<Parameters<typeof verifySlackSignature>[0]> = {}) {
  const signed = signSlackRequest(rawBody, secret, now);
  return verifySlackSignature({
    ...signed,
    rawBody,
    secret,
    now,
    toleranceSeconds: 300,
    ...overrides,
  });
}

describe("verifySlackSignature", () => {
  it("accepts a request signed with the secret", () => {
    expect(check()).toEqual({ accepted: true });
  });

  it("matches Slack's documented signing base string", () => {
    // From Slack's guide to verifying requests.
    const body = Buffer.from(
      "token=xyzz0WbapA4vBCDEFasx0q6G&team_id=T1DC2JH3J&team_domain=testteamnow&channel_id=G8PSS9T3V&channel_name=foobar&user_id=U2CERLKJA&user_name=roadrunner&command=%2Fwebhook-collect&text=&response_url=https%3A%2F%2Fhooks.slack.com%2Fcommands%2FT1DC2JH3J%2F397700885554%2F96rGlfmibIGlgcZRskXaIFfN&trigger_id=398738663015.47445629121.803a0bc887a14d10d2c447fce8b6703c",
    );

    expect(
      verifySlackSignature({
        signature: "v0=a2114d57b48eac39b9ad189dd8316235a7b4a8d21a10bd27519666489c69b503",
        timestamp: "1531420618",
        rawBody: body,
        secret: "8f742231b10e8888abcd99yyyzzz85a5",
        now: new Date(1_531_420_618_000),
        toleranceSeconds: 300,
      }),
    ).toEqual({ accepted: true });
  });

  it.each([
    ["missing", { signature: undefined }],
    ["missing", { timestamp: "" }],
    ["malformed", { signature: "v1=abc" }],
    ["malformed", { timestamp: "yesterday" }],
    ["expired", { now: new Date(now.getTime() + 301_000) }],
    ["mismatch", { secret: "another-secret" }],
    ["mismatch", { rawBody: Buffer.from("payload=%7B%22x%22%7D") }],
  ] as const)("rejects as %s", (reason, overrides) => {
    expect(check(overrides)).toEqual({ accepted: false, reason });
  });
});
