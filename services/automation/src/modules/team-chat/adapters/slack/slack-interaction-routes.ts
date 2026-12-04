import type { FastifyError, FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Clock } from "../../../../shared/clock.ts";
import type { HandleInteraction } from "../../application/team-chat-interactions.ts";
import { readSlackInteraction } from "./slack-interaction-payload.ts";
import {
  slackSignatureHeaderName,
  slackTimestampHeaderName,
  verifySlackSignature,
} from "./slack-request-signature.ts";

export interface SlackInteractionRouteDependencies {
  readonly signingSecret: string;
  readonly clock: Clock;
  readonly handle: HandleInteraction;
  readonly toleranceSeconds?: number;
}

class SlackRequestError extends Error {
  readonly statusCode: number;
  readonly detail: Readonly<Record<string, string>>;

  constructor(statusCode: number, code: string, detail: Readonly<Record<string, string>> = {}) {
    super(code);
    this.name = "SlackRequestError";
    this.statusCode = statusCode;
    this.detail = detail;
  }
}

// Slack posts button presses and form submissions here, form encoded with the
// interaction as JSON in a "payload" field. Slack waits three seconds for an
// answer, so the handler only starts work and returns.
export function registerSlackInteractionRoutes(
  server: FastifyInstance,
  { signingSecret, clock, handle, toleranceSeconds = 300 }: SlackInteractionRouteDependencies,
): void {
  // Its own scope, so the signed parser applies here only and no other parser
  // can let an unsigned body through.
  server.register(async (scope) => {
    scope.removeAllContentTypeParsers();
    scope.addContentTypeParser(
      "application/x-www-form-urlencoded",
      { parseAs: "buffer" },
      (request: FastifyRequest, rawBody: Buffer, done) => {
        const verdict = verifySlackSignature({
          signature: header(request, slackSignatureHeaderName),
          timestamp: header(request, slackTimestampHeaderName),
          rawBody,
          secret: signingSecret,
          now: clock.now(),
          toleranceSeconds,
        });
        if (!verdict.accepted) {
          done(new SlackRequestError(401, "signature_rejected", { reason: verdict.reason }));
          return;
        }
        try {
          const payload = new URLSearchParams(rawBody.toString("utf8")).get("payload");
          done(null, JSON.parse(payload ?? "null"));
        } catch {
          done(new SlackRequestError(400, "invalid_payload"));
        }
      },
    );
    scope.setErrorHandler(sendSlackError);

    scope.post("/slack/interactions", async (request, reply) => {
      const interaction = readSlackInteraction(request.body);
      if (interaction === undefined) {
        return reply.code(200).send();
      }
      const outcome = await handle(interaction);
      if (outcome.kind === "form_errors") {
        return reply.code(200).send({ response_action: "errors", errors: outcome.errors });
      }
      return reply.code(200).send();
    });
  });
}

function header(request: FastifyRequest, name: string): string | undefined {
  const value = request.headers[name];
  return typeof value === "string" ? value : undefined;
}

function sendSlackError(error: FastifyError, _request: unknown, reply: FastifyReply) {
  if (error instanceof SlackRequestError) {
    return reply.code(error.statusCode).send({ error: error.message, ...error.detail });
  }
  throw error;
}
