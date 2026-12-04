import { createHash, timingSafeEqual } from "node:crypto";

// Checks an Authorization header against the console token in constant time.
// Both sides are hashed first so their lengths always match.
export function bearerTokenMatches(header: string | undefined, token: string): boolean {
  const presented = /^Bearer (\S+)$/.exec(header ?? "")?.[1];
  if (presented === undefined) {
    return false;
  }
  return timingSafeEqual(digest(presented), digest(token));
}

function digest(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}
