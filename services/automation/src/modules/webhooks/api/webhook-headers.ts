import type { IncomingHttpHeaders } from "node:http";
import { z } from "zod";
import { eventIdHeaderName, signatureHeaderName } from "../domain/webhook-signature.ts";

const eventIdSchema = z.string().regex(/^[A-Za-z0-9._:-]{1,200}$/);

// A header sent twice arrives as an array. Joining with a comma makes it fail
// both the event id pattern and the signature format, which is the intent.
function singleValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value.join(",") : value;
}

export function readEventId(headers: IncomingHttpHeaders): string | undefined {
  const parsed = eventIdSchema.safeParse(singleValue(headers[eventIdHeaderName]));
  return parsed.success ? parsed.data : undefined;
}

export function readSignature(headers: IncomingHttpHeaders): string | undefined {
  return singleValue(headers[signatureHeaderName]);
}
