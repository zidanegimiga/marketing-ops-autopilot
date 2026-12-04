import type { Clock } from "../../../shared/clock.ts";
import type { Crm, CustomerHistory } from "../../crm/application/crm.ts";
import type { WorkflowDefinition } from "../../runs/application/workflow-definition.ts";
import type { TeamChat } from "../../team-chat/application/team-chat.ts";
import { type FeedbackItem, feedbackItemSchema } from "../domain/feedback.ts";
import type { StoredReply } from "../domain/feedback-record.ts";
import type { ClassifyFeedback } from "./classify-feedback.ts";
import type { DraftSupportReply } from "./draft-support-reply.ts";
import { feedbackAlert, triageFeedbackWorkflow } from "./feedback-alert.ts";
import type { FeedbackRepository } from "./feedback-repository.ts";
import type { FindSupportSources } from "./find-support-sources.ts";

export interface TriageFeedbackDependencies {
  readonly classify: ClassifyFeedback;
  readonly findSources: FindSupportSources;
  readonly draftReply: DraftSupportReply;
  readonly crm: Pick<Crm, "findCustomer">;
  readonly feedback: FeedbackRepository;
  readonly teamChat: TeamChat;
  readonly clock: Clock;
  readonly timeZone: string;
}

export function createTriageFeedbackWorkflow(
  dependencies: TriageFeedbackDependencies,
): WorkflowDefinition<FeedbackItem> {
  const { classify, findSources, draftReply, crm, feedback, teamChat, clock, timeZone } =
    dependencies;
  return {
    name: triageFeedbackWorkflow,
    // Finding the customer in HubSpot, the policy that applies and writing a
    // careful first reply.
    minutesSavedPerRun: 12,
    // Kept in UTC, so the stored item reads back the same from any store.
    parseInput: (input) => {
      const item = feedbackItemSchema.parse(input);
      return { ...item, receivedAt: new Date(item.receivedAt).toISOString() };
    },
    async execute(item, steps) {
      const { classification, corrections } = await steps.run("classify", () => classify(item));

      // Unhappy customers, and emails that ask something, need a person.
      // Other items are only recorded, for the weekly themes.
      const needsAttention =
        classification.sentiment === "negative" ||
        (item.kind === "support_email" && classification.sentiment !== "positive");
      if (!needsAttention) {
        await steps.run("save-feedback", () =>
          feedback.save({
            id: steps.runId,
            item,
            classification,
            corrections,
            reply: { status: "not_needed" },
            customerContactId: null,
            createdAt: clock.now(),
          }),
        );
        return;
      }

      const sources = await steps.run("find-sources", () => findSources(item));
      const reply = await steps.run("draft-reply", async (): Promise<StoredReply> => {
        const draft = await draftReply({ item, classification, sources });
        return draft.status === "drafted"
          ? {
              status: "drafted",
              body: draft.body,
              sources: draft.cited.map(({ id, kind, title }) => ({ id, kind, title })),
            }
          : { status: "withheld", problems: draft.problems };
      });

      const email = item.customer.email ?? null;
      const phone = item.customer.phone ?? null;
      const customer: CustomerHistory | null | undefined =
        email === null && phone === null
          ? undefined
          : await steps.run("find-customer", () => crm.findCustomer({ email, phone }));

      await steps.run("save-feedback", () =>
        feedback.save({
          id: steps.runId,
          item,
          classification,
          corrections,
          reply,
          customerContactId: customer?.contactId ?? null,
          createdAt: clock.now(),
        }),
      );

      const message = feedbackAlert({
        feedbackId: steps.runId,
        item,
        classification,
        corrections,
        reply,
        customer,
        timeZone,
      });
      const posted = await steps.run("post-alert", () => teamChat.post("support", message));
      await steps.run("remember-alert", () =>
        feedback.recordAlert(steps.runId, { ...posted, content: message }),
      );
    },
  };
}
