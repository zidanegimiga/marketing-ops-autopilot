import { generateKeyPairSync } from "node:crypto";
import type { ServiceAccountKey } from "../service-account-key.ts";

// A key made for the test run, so no key is ever kept in the repository.
const { privateKey, publicKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
  publicKeyEncoding: { type: "spki", format: "pem" },
});

export const testServiceAccount: ServiceAccountKey = {
  clientEmail: "report-sheet@halden-reports.iam.gserviceaccount.com",
  privateKey,
};

export const testServiceAccountPublicKey = publicKey;

export function testKeyFile(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    type: "service_account",
    client_email: testServiceAccount.clientEmail,
    private_key: privateKey,
    ...overrides,
  });
}
