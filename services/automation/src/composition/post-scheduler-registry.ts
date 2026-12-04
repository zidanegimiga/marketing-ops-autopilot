import type { FastifyBaseLogger } from "fastify";
import type { PostSchedulerConfiguration } from "../configuration/configuration-schema.ts";
import { createBufferPostScheduler } from "../modules/content/adapters/buffer/buffer-post-scheduler.ts";
import { createLogPostScheduler } from "../modules/content/adapters/log/log-post-scheduler.ts";
import type { PostScheduler } from "../modules/content/application/post-scheduler.ts";

export interface PostSchedulerDependencies {
  readonly fetch: typeof fetch;
  readonly logger: FastifyBaseLogger;
}

type PostSchedulerFactories = {
  readonly [Adapter in PostSchedulerConfiguration["adapter"]]: (
    configuration: Extract<PostSchedulerConfiguration, { adapter: Adapter }>,
    dependencies: PostSchedulerDependencies,
  ) => PostScheduler;
};

const postSchedulerFactories: PostSchedulerFactories = {
  log: (_configuration, { logger }) => createLogPostScheduler(logger),
  buffer: (configuration, { fetch }) => createBufferPostScheduler(configuration, fetch),
};

export function createPostScheduler(
  configuration: PostSchedulerConfiguration,
  dependencies: PostSchedulerDependencies,
): PostScheduler {
  const factory = postSchedulerFactories[configuration.adapter] as (
    configuration: PostSchedulerConfiguration,
    dependencies: PostSchedulerDependencies,
  ) => PostScheduler;
  return factory(configuration, dependencies);
}
