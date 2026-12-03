import type { FastifyError, FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import type { Clock } from "../../../shared/clock.ts";
import type { AcceptRun } from "../../runs/application/accept-run.ts";
import {
  InvalidWorkflowInputError,
  UnknownWorkflowError,
} from "../../runs/application/run-errors.ts";
import { defaultToleranceSeconds } from "../domain/webhook-signature.ts";
import { createSignedJsonParser } from "./signed-json-parser.ts";
import { readEventId } from "./webhook-headers.ts";
import { WebhookRequestError } from "./webhook-request-error.ts";

export interface WebhookRouteDependencies {
  readonly acceptRun: AcceptRun;
  readonly signingSecret: string;
  readonly clock: Clock;
  readonly toleranceSeconds?: number;
}

const routeParametersSchema = z.object({ workflow: z.string().regex(/^[a-z0-9-]{1,64}$/) });

export function registerWebhookRoutes(
  server: FastifyInstance,
  {
    acceptRun,
    signingSecret,
    clock,
    toleranceSeconds = defaultToleranceSeconds,
  }: WebhookRouteDependencies,
): void {
  // Registered as its own scope so the signed parser and error handler apply
  // to webhook routes only. Every other parser is removed: Fastify's built-in
  // text/plain parser would otherwise let an unsigned body through.
  server.register(async (scope) => {
    scope.removeAllContentTypeParsers();
    scope.addContentTypeParser(
      "application/json",
      { parseAs: "buffer" },
      createSignedJsonParser({ signingSecret, clock, toleranceSeconds }),
    );
    scope.setErrorHandler(sendWebhookError);

    scope.post("/webhooks/:workflow", async (request, reply) => {
      const parameters = routeParametersSchema.safeParse(request.params);
      const eventId = readEventId(request.headers);
      if (!parameters.success) {
        return reply.code(404).send({ error: "unknown_workflow" });
      }
      if (eventId === undefined) {
        return reply.code(400).send({ error: "invalid_event_id" });
      }

      const outcome = await acceptRun({
        workflow: parameters.data.workflow,
        triggerKey: eventId,
        input: request.body,
      });
      return reply.code(outcome.duplicate ? 200 : 202).send(outcome);
    });
  });
}

function sendWebhookError(error: FastifyError, _request: unknown, reply: FastifyReply) {
  if (error instanceof WebhookRequestError) {
    return reply.code(error.statusCode).send({ error: error.code, ...error.detail });
  }
  if (error instanceof UnknownWorkflowError) {
    return reply.code(404).send({ error: "unknown_workflow" });
  }
  if (error instanceof InvalidWorkflowInputError) {
    return reply.code(422).send({ error: "invalid_input", problems: error.problems });
  }
  // Anything else goes to Fastify's default handling.
  throw error;
}
