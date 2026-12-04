import { z } from "zod/mini";

export const runStatuses = ["running", "succeeded", "dead_lettered"] as const;

export type RunStatus = (typeof runStatuses)[number];

// The answers of the service's console routes. Each is checked when it
// arrives, so a changed route shows up as one clear error.
export const runSchema = z.object({
  id: z.string(),
  workflow: z.string(),
  triggerKey: z.string(),
  status: z.enum(runStatuses),
  failedStep: z.nullable(z.string()),
  failureReason: z.nullable(z.string()),
  minutesSaved: z.number(),
  startedAt: z.string(),
  finishedAt: z.nullable(z.string()),
});

export const runPageSchema = z.object({
  runs: z.array(runSchema),
  next: z.nullable(z.string()),
});

export const stepSchema = z.object({
  name: z.string(),
  status: z.enum(["succeeded", "failed"]),
  attempts: z.number(),
  lastError: z.nullable(z.string()),
  output: z.unknown(),
});

export const runDetailSchema = z.object({
  run: z.extend(runSchema, { input: z.unknown() }),
  steps: z.array(stepSchema),
});

export const weekSummarySchema = z.object({
  weekStartsAt: z.string(),
  timeZone: z.string(),
  minutesSaved: z.number(),
  workflows: z.array(
    z.object({
      workflow: z.string(),
      running: z.number(),
      succeeded: z.number(),
      deadLettered: z.number(),
    }),
  ),
  deadLetters: z.number(),
});

export const resendAnswerSchema = z.object({ runId: z.string(), status: z.enum(runStatuses) });

export type Run = z.infer<typeof runSchema>;
export type RunPage = z.infer<typeof runPageSchema>;
export type Step = z.infer<typeof stepSchema>;
export type RunDetail = z.infer<typeof runDetailSchema>;
export type WeekSummary = z.infer<typeof weekSummarySchema>;

export interface RunFilters {
  readonly status?: RunStatus | undefined;
  readonly workflow?: string | undefined;
}

export interface RunListRequest extends RunFilters {
  readonly before?: string | undefined;
  readonly limit?: number | undefined;
}

// The token was refused: the person has to sign in again.
export class UnauthorizedError extends Error {
  constructor() {
    super("The console token was refused");
    this.name = "UnauthorizedError";
  }
}

// Any other refusal, with the service's error code.
export class ConsoleApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string) {
    super(`The service answered ${status}: ${code}`);
    this.name = "ConsoleApiError";
    this.status = status;
    this.code = code;
  }
}

export interface ConsoleApi {
  listRuns(request: RunListRequest): Promise<RunPage>;
  getRun(runId: string): Promise<RunDetail>;
  resendRun(runId: string): Promise<void>;
  getSummary(): Promise<WeekSummary>;
}
