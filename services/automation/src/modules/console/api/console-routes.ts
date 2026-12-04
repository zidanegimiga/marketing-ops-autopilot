import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { Clock } from "../../../shared/clock.ts";
import type { ResendRun } from "../../runs/application/resend-run.ts";
import { RunNotFoundError, RunNotResendableError } from "../../runs/application/run-errors.ts";
import type { RunRepository } from "../../runs/application/run-repository.ts";
import { type Run, runStatuses, type StepRecord } from "../../runs/domain/run.ts";
import { startOfWeek } from "../domain/week.ts";
import { bearerTokenMatches } from "./console-token.ts";
import { decodeRunCursor, encodeRunCursor } from "./run-cursor.ts";

export interface ConsoleRouteDependencies {
  readonly token: string;
  readonly repository: RunRepository;
  readonly resendRun: ResendRun;
  readonly clock: Clock;
  readonly timeZone: string;
}

const listQuerySchema = z.object({
  status: z.enum(runStatuses).optional(),
  workflow: z
    .string()
    .regex(/^[a-z0-9-]{1,64}$/)
    .optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  before: z.string().max(200).optional(),
});

const runParametersSchema = z.object({ id: z.string().min(1).max(100) });

// What the operations console reads and the one thing it changes: resending
// a dead-lettered run. Every route needs the console token.
export function registerConsoleRoutes(
  server: FastifyInstance,
  { token, repository, resendRun, clock, timeZone }: ConsoleRouteDependencies,
): void {
  server.register(
    async (scope) => {
      scope.addHook("onRequest", async (request, reply) => {
        if (!bearerTokenMatches(request.headers.authorization, token)) {
          return reply
            .code(401)
            .header("www-authenticate", "Bearer")
            .send({ error: "unauthorized" });
        }
      });

      scope.get("/runs", async (request, reply) => {
        const query = listQuerySchema.safeParse(request.query);
        const before =
          query.success && query.data.before !== undefined
            ? decodeRunCursor(query.data.before)
            : undefined;
        if (!query.success || (query.data.before !== undefined && before === undefined)) {
          return reply.code(400).send({ error: "invalid_query" });
        }
        const { status, workflow, limit } = query.data;
        const page = await repository.listRuns({
          limit,
          before,
          ...(status === undefined ? {} : { status }),
          ...(workflow === undefined ? {} : { workflow }),
        });
        return {
          runs: page.runs.map(toRunView),
          next: page.next === null ? null : encodeRunCursor(page.next),
        };
      });

      scope.get("/runs/:id", async (request, reply) => {
        const { id } = runParametersSchema.parse(request.params);
        const run = await repository.findRun(id);
        if (run === undefined) {
          return reply.code(404).send({ error: "run_not_found" });
        }
        const steps = await repository.listSteps(id);
        return { run: { ...toRunView(run), input: run.input }, steps: steps.map(toStepView) };
      });

      scope.post("/runs/:id/resend", async (request, reply) => {
        const { id } = runParametersSchema.parse(request.params);
        try {
          return reply.code(202).send(await resendRun(id));
        } catch (error) {
          if (error instanceof RunNotFoundError) {
            return reply.code(404).send({ error: "run_not_found" });
          }
          if (error instanceof RunNotResendableError) {
            return reply.code(409).send({ error: "not_dead_lettered" });
          }
          throw error;
        }
      });

      scope.get("/summary", async () => {
        const weekStartsAt = startOfWeek(clock.now(), timeZone);
        const summary = await repository.summarize(weekStartsAt);
        return { weekStartsAt: weekStartsAt.toISOString(), timeZone, ...summary };
      });
    },
    { prefix: "/api/console" },
  );
}

function toRunView(run: Run) {
  return {
    id: run.id,
    workflow: run.workflow,
    triggerKey: run.triggerKey,
    status: run.status,
    failedStep: run.failedStep,
    failureReason: run.failureReason,
    minutesSaved: run.minutesSaved,
    startedAt: run.startedAt.toISOString(),
    finishedAt: run.finishedAt?.toISOString() ?? null,
  };
}

function toStepView(step: StepRecord) {
  return {
    name: step.name,
    status: step.status,
    attempts: step.attempts,
    lastError: step.lastError,
    output: step.output,
  };
}
