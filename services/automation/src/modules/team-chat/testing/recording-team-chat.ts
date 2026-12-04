import type {
  PostedMessage,
  TeamChat,
  TeamChatDestination,
  TeamForm,
  TeamMessage,
} from "../application/team-chat.ts";

// Keeps everything sent to it, for tests to inspect. Posts and thread replies
// share one message counter, like a real chat tool's timestamps.
export function createRecordingTeamChat() {
  const posts: Array<{ destination: TeamChatDestination; message: TeamMessage }> = [];
  const replies: Array<{ thread: PostedMessage; message: TeamMessage }> = [];
  const updates: Array<{ posted: PostedMessage; message: TeamMessage }> = [];
  const forms: Array<{ trigger: string; form: TeamForm }> = [];
  let sent = 0;
  const chat: TeamChat = {
    name: "recording",
    async post(destination, message) {
      posts.push({ destination, message });
      sent += 1;
      return { channel: destination, messageId: `message-${sent}` };
    },
    async reply(thread, message) {
      replies.push({ thread, message });
      sent += 1;
      return { channel: thread.channel, messageId: `message-${sent}` };
    },
    async update(posted, message) {
      updates.push({ posted, message });
    },
    async openForm(trigger, form) {
      forms.push({ trigger, form });
    },
  };
  return { chat, posts, replies, updates, forms };
}
