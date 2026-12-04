import type { FastifyBaseLogger } from "fastify";
import type { EmailConfiguration } from "../configuration/configuration-schema.ts";
import { createBrevoEmailSender } from "../modules/email/adapters/brevo/brevo-email-sender.ts";
import { createLogEmailSender } from "../modules/email/adapters/log/log-email-sender.ts";
import type { EmailSender } from "../modules/email/application/email-sender.ts";

export interface EmailSenderDependencies {
  readonly fetch: typeof fetch;
  readonly logger: FastifyBaseLogger;
}

type EmailSenderFactories = {
  readonly [Adapter in EmailConfiguration["adapter"]]: (
    configuration: Extract<EmailConfiguration, { adapter: Adapter }>,
    dependencies: EmailSenderDependencies,
  ) => EmailSender;
};

const emailSenderFactories: EmailSenderFactories = {
  log: (_configuration, { logger }) => createLogEmailSender(logger),
  brevo: (configuration, { fetch }) => createBrevoEmailSender(configuration, fetch),
};

export function createEmailSender(
  configuration: EmailConfiguration,
  dependencies: EmailSenderDependencies,
): EmailSender {
  const factory = emailSenderFactories[configuration.adapter] as (
    configuration: EmailConfiguration,
    dependencies: EmailSenderDependencies,
  ) => EmailSender;
  return factory(configuration, dependencies);
}
