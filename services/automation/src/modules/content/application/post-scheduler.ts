import type { ContentChannel } from "../domain/channel-brief.ts";

export interface PostToSchedule {
  readonly draftId: string;
  readonly channel: ContentChannel;
  readonly text: string;
  readonly publishAt: Date;
}

export interface ScheduledPost {
  // The scheduler's name and its own id for the post.
  readonly scheduler: string;
  readonly postId: string;
}

// Puts an approved piece in a publishing queue. Each scheduler handles only
// the content channels it has somewhere to post to.
export interface PostScheduler {
  readonly name: string;
  readonly channels: readonly ContentChannel[];
  schedule(post: PostToSchedule): Promise<ScheduledPost>;
}
