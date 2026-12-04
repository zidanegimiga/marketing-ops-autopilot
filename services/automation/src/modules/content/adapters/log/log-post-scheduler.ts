import type { FastifyBaseLogger } from "fastify";
import type { PostScheduler } from "../../application/post-scheduler.ts";

// Writes posts to the service log instead of scheduling them. The default
// when no scheduler is set up, so approval runs end to end without accounts.
export function createLogPostScheduler(logger: FastifyBaseLogger): PostScheduler {
  return {
    name: "log",
    channels: ["linkedin"],
    async schedule(post) {
      logger.info(
        {
          draftId: post.draftId,
          channel: post.channel,
          publishAt: post.publishAt.toISOString(),
          text: post.text,
        },
        "post written to the log instead of scheduled",
      );
      return { scheduler: "log", postId: `log:${post.draftId}` };
    },
  };
}
