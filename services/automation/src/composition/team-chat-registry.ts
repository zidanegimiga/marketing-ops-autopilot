import type { FastifyBaseLogger } from "fastify";
import type { TeamChatConfiguration } from "../configuration/configuration-schema.ts";
import { createLogTeamChat } from "../modules/team-chat/adapters/log/log-team-chat.ts";
import { createSlackTeamChat } from "../modules/team-chat/adapters/slack/slack-team-chat.ts";
import type { TeamChat } from "../modules/team-chat/application/team-chat.ts";

export interface TeamChatDependencies {
  readonly fetch: typeof fetch;
  readonly logger: FastifyBaseLogger;
}

type TeamChatFactories = {
  readonly [Adapter in TeamChatConfiguration["adapter"]]: (
    configuration: Extract<TeamChatConfiguration, { adapter: Adapter }>,
    dependencies: TeamChatDependencies,
  ) => TeamChat;
};

const teamChatFactories: TeamChatFactories = {
  log: (_configuration, { logger }) => createLogTeamChat(logger),
  slack: (configuration, { fetch }) => createSlackTeamChat(configuration, fetch),
};

export function createTeamChat(
  configuration: TeamChatConfiguration,
  dependencies: TeamChatDependencies,
): TeamChat {
  const factory = teamChatFactories[configuration.adapter] as (
    configuration: TeamChatConfiguration,
    dependencies: TeamChatDependencies,
  ) => TeamChat;
  return factory(configuration, dependencies);
}
