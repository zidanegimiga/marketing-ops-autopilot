// The same run and step always produce the same key, so a resent run reuses the
// keys of its first attempt and vendors can drop the duplicate call.
export function idempotencyKeyFor(runId: string, stepName: string): string {
  return `${runId}:${stepName}`;
}
