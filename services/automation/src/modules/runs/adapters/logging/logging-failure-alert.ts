import type { FastifyBaseLogger } from "fastify";
import type { FailureAlert } from "../../application/failure-alert.ts";

// Writes dead letters to the service log. Stands in until the Slack alert
// adapter exists, and stays useful when running without Slack.
export function createLoggingFailureAlert(logger: FastifyBaseLogger): FailureAlert {
  return {
    async runDeadLettered(run) {
      logger.error(
        {
          runId: run.id,
          workflow: run.workflow,
          failedStep: run.failedStep,
          failureReason: run.failureReason,
        },
        "run moved to the dead-letter list",
      );
    },
  };
}
