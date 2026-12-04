import { z } from "zod";
import { permanentFailure, transientFailure } from "../../../runs/domain/step-failure.ts";
import type { PostScheduler } from "../../application/post-scheduler.ts";
import type { ContentChannel } from "../../domain/channel-brief.ts";

export interface BufferSettings {
  readonly apiKey: string;
  // Buffer's channel id for each content channel it posts to.
  readonly channelIds: Readonly<Partial<Record<ContentChannel, string>>>;
  readonly timeoutMilliseconds: number;
}

const apiUrl = "https://api.buffer.com";

const createPostMutation = `mutation SchedulePost($input: CreatePostInput!) {
  createPost(input: $input) {
    __typename
    ... on PostActionSuccess { post { id } }
    ... on MutationError { message }
  }
}`;

const answerSchema = z.object({
  data: z
    .object({
      createPost: z.object({
        __typename: z.string(),
        post: z.object({ id: z.string() }).optional(),
        message: z.string().optional(),
      }),
    })
    .nullish(),
  errors: z
    .array(
      z.object({
        message: z.string(),
        extensions: z.object({ code: z.string().optional() }).optional(),
      }),
    )
    .optional(),
});

// Schedules posts through Buffer's GraphQL API with a personal API key. The
// key travels in the Authorization header and never appears in an error.
export function createBufferPostScheduler(
  settings: BufferSettings,
  fetchFunction: typeof fetch,
): PostScheduler {
  const channels = (Object.keys(settings.channelIds) as ContentChannel[]).filter(
    (channel) => settings.channelIds[channel] !== undefined,
  );
  return {
    name: "buffer",
    channels,
    async schedule(post) {
      const channelId = settings.channelIds[post.channel];
      if (channelId === undefined) {
        throw permanentFailure(`No Buffer channel is set up for ${post.channel}`);
      }
      const response = await send(
        {
          query: createPostMutation,
          variables: {
            input: {
              channelId,
              text: post.text,
              schedulingType: "automatic",
              mode: "customScheduled",
              dueAt: post.publishAt.toISOString(),
              assets: [],
              needsApproval: false,
            },
          },
        },
        settings,
        fetchFunction,
      );
      const body: unknown = await response.json().catch(() => undefined);
      if (response.status === 401) {
        throw permanentFailure("Buffer rejected the API key. Check BUFFER_API_KEY");
      }
      if (response.status === 429 || response.status >= 500) {
        throw transientFailure(`Buffer answered ${response.status}`);
      }
      const parsed = answerSchema.safeParse(body);
      if (!parsed.success) {
        throw permanentFailure(`Buffer answered ${response.status} in an unexpected shape`);
      }
      const [error] = parsed.data.errors ?? [];
      if (error !== undefined) {
        const message = `Buffer refused the post: ${error.message}`;
        throw error.extensions?.code === "RATE_LIMIT_EXCEEDED"
          ? transientFailure(message)
          : permanentFailure(message);
      }
      const result = parsed.data.data?.createPost;
      if (result?.post !== undefined) {
        return { scheduler: "buffer", postId: result.post.id };
      }
      throw permanentFailure(
        `Buffer refused the post: ${result?.message ?? `no post in a ${result?.__typename ?? "missing"} answer`}`,
      );
    },
  };
}

async function send(
  body: unknown,
  settings: BufferSettings,
  fetchFunction: typeof fetch,
): Promise<Response> {
  try {
    return await fetchFunction(apiUrl, {
      method: "POST",
      headers: {
        authorization: `Bearer ${settings.apiKey}`,
        "content-type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(settings.timeoutMilliseconds),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "TimeoutError") {
      // Buffer may have created the post, and it has no idempotency key, so
      // trying again could post twice.
      throw permanentFailure(
        `Buffer did not answer within ${settings.timeoutMilliseconds / 1000} seconds. Check the Buffer queue before resending, since the post may have been created`,
        error,
      );
    }
    throw transientFailure("Buffer is not reachable", error);
  }
}
