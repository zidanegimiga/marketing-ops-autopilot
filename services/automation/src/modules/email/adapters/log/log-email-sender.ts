import type { FastifyBaseLogger } from "fastify";
import type { EmailSender } from "../../application/email-sender.ts";

// Writes emails to the service log instead of sending them. The default when
// no email provider is set up.
export function createLogEmailSender(logger: FastifyBaseLogger): EmailSender {
  return {
    name: "log",
    async send(email) {
      logger.info(
        {
          to: email.to.email,
          fromName: email.fromName,
          subject: email.subject,
          text: email.text,
        },
        "email written to the log instead of sent",
      );
      return { messageId: `log:${email.idempotencyKey}` };
    },
  };
}
