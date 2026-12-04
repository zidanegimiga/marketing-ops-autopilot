import { describe, expect, it } from "vitest";
import { parseServiceAccountKey, readServiceAccountKey } from "./service-account-key.ts";
import { testKeyFile, testServiceAccount } from "./testing/test-service-account.ts";

describe("service account key file", () => {
  it("reads the account's email and private key", () => {
    expect(parseServiceAccountKey(testKeyFile(), "key.json")).toEqual(testServiceAccount);
  });

  it.each([
    ["not JSON", "{report"],
    ["another kind of credential", testKeyFile({ type: "authorized_user" })],
    ["a key that is not a private key", testKeyFile({ private_key: "not a key" })],
  ])("refuses %s without repeating what is in it", (_case, text) => {
    let message = "";
    try {
      parseServiceAccountKey(text, "/keys/report.json");
    } catch (error) {
      message = String(error);
    }

    expect(message).toContain("/keys/report.json is not a Google service account key file");
    expect(message).not.toContain("BEGIN");
  });

  it("names the file it cannot read", () => {
    expect(() => readServiceAccountKey("/nowhere/report.json")).toThrow(
      "Cannot read the Google service account key file at /nowhere/report.json",
    );
  });
});
