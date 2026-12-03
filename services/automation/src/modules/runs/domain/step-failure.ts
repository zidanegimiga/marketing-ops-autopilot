export type FailureKind = "transient" | "permanent";

// Adapters throw a StepFailure to say whether trying again could help:
// transient for timeouts, rate limits and server errors; permanent for
// rejected input, missing fields and anything else a retry cannot fix.
export class StepFailure extends Error {
  readonly kind: FailureKind;

  constructor(kind: FailureKind, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "StepFailure";
    this.kind = kind;
  }
}

export function transientFailure(message: string, cause?: unknown): StepFailure {
  return new StepFailure("transient", message, { cause });
}

export function permanentFailure(message: string, cause?: unknown): StepFailure {
  return new StepFailure("permanent", message, { cause });
}

// Errors that no adapter classified are treated as permanent: retrying an
// unexpected error usually repeats it.
export function classifyFailure(error: unknown): StepFailure {
  if (error instanceof StepFailure) {
    return error;
  }
  const message = error instanceof Error ? error.message : "unknown failure";
  return permanentFailure(message, error);
}
