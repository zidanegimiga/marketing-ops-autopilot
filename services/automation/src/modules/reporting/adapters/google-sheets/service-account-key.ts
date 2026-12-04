import { createPrivateKey } from "node:crypto";
import { readFileSync } from "node:fs";
import { z } from "zod";

export interface ServiceAccountKey {
  readonly clientEmail: string;
  readonly privateKey: string;
}

const keyFileSchema = z.object({
  type: z.literal("service_account"),
  client_email: z.email(),
  private_key: z.string().min(1),
});

// Reads the key file Google Cloud gives for a service account. Errors name
// the file but never repeat what is in it.
export function readServiceAccountKey(path: string): ServiceAccountKey {
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch {
    throw new Error(`Cannot read the Google service account key file at ${path}`);
  }
  return parseServiceAccountKey(text, path);
}

export function parseServiceAccountKey(text: string, source: string): ServiceAccountKey {
  const notAKey = new Error(
    `${source} is not a Google service account key file. Create a JSON key for the service account in Google Cloud`,
  );
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw notAKey;
  }
  const key = keyFileSchema.safeParse(parsed);
  if (!key.success) {
    throw notAKey;
  }
  try {
    createPrivateKey(key.data.private_key);
  } catch {
    throw notAKey;
  }
  return { clientEmail: key.data.client_email, privateKey: key.data.private_key };
}
