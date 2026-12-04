import { sign } from "node:crypto";
import { z } from "zod";
import type { Clock } from "../../../../shared/clock.ts";
import { permanentFailure, transientFailure } from "../../../runs/domain/step-failure.ts";
import type { ServiceAccountKey } from "./service-account-key.ts";

export type GetAccessToken = () => Promise<string>;

export interface AccessTokenSettings {
  readonly scope: string;
  readonly timeoutMilliseconds: number;
  readonly clock: Clock;
}

export const googleTokenUrl = "https://oauth2.googleapis.com/token";

const tokenSchema = z.object({
  access_token: z.string().min(1),
  expires_in: z.number().positive(),
});
const tokenErrorSchema = z.object({
  error: z.string(),
  error_description: z.string().optional(),
});

// Google's sign-in for a service account: a JWT signed with the account's
// key, exchanged for an access token that lasts up to an hour. The token is
// reused until a minute before it runs out.
export function createGoogleAccessToken(
  key: ServiceAccountKey,
  settings: AccessTokenSettings,
  fetchFunction: typeof fetch,
): GetAccessToken {
  let cached: { token: string; renewAt: number } | undefined;

  return async () => {
    const now = settings.clock.now().getTime();
    if (cached !== undefined && now < cached.renewAt) {
      return cached.token;
    }
    const issuedAt = Math.floor(now / 1000);
    const assertion = signedJwt(key, settings.scope, issuedAt);

    let response: Response;
    try {
      response = await fetchFunction(googleTokenUrl, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
          assertion,
        }).toString(),
        signal: AbortSignal.timeout(settings.timeoutMilliseconds),
      });
    } catch (error) {
      throw transientFailure("Google sign-in is not reachable", error);
    }

    const body: unknown = await response.json().catch(() => undefined);
    if (response.ok) {
      const token = tokenSchema.safeParse(body);
      if (!token.success) {
        throw permanentFailure("Google sign-in answered without an access token");
      }
      cached = {
        token: token.data.access_token,
        renewAt: (issuedAt + token.data.expires_in - 60) * 1000,
      };
      return cached.token;
    }
    if (response.status === 429 || response.status >= 500) {
      throw transientFailure(`Google sign-in answered ${response.status}`);
    }
    const problem = tokenErrorSchema.safeParse(body);
    const detail = problem.success
      ? (problem.data.error_description ?? problem.data.error)
      : `status ${response.status}`;
    throw permanentFailure(
      `Google refused the service account key (${detail.replace(/\.$/, "")}). Check GOOGLE_SERVICE_ACCOUNT_KEY_FILE`,
    );
  };
}

function signedJwt(key: ServiceAccountKey, scope: string, issuedAt: number): string {
  const header = encode({ alg: "RS256", typ: "JWT" });
  const claims = encode({
    iss: key.clientEmail,
    scope,
    aud: googleTokenUrl,
    iat: issuedAt,
    exp: issuedAt + 3600,
  });
  const signature = sign("sha256", Buffer.from(`${header}.${claims}`), key.privateKey);
  return `${header}.${claims}.${signature.toString("base64url")}`;
}

function encode(value: object): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}
