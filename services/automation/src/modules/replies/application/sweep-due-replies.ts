import type { Clock } from "../../../shared/clock.ts";
import type { AcceptRun } from "../../runs/application/accept-run.ts";
import type { LeadReplyRepository } from "./lead-reply-repository.ts";
import { escalateLeadReplyWorkflow, escalateTriggerKey } from "./reply-actions.ts";

export interface SweepDueRepliesDependencies {
  readonly repository: LeadReplyRepository;
  readonly acceptRun: AcceptRun;
  readonly clock: Clock;
  readonly batchSize?: number;
}

// Accepts an escalation run for each reply past its due time and answers how
// many were new. A reply already escalating is found by its trigger key and
// counted as a duplicate, so two instances sweeping at once are harmless.
export function createSweepDueReplies({
  repository,
  acceptRun,
  clock,
  batchSize = 50,
}: SweepDueRepliesDependencies): () => Promise<number> {
  return async () => {
    const due = await repository.listDueForEscalation(clock.now(), batchSize);
    let accepted = 0;
    for (const reply of due) {
      const outcome = await acceptRun({
        workflow: escalateLeadReplyWorkflow,
        triggerKey: escalateTriggerKey(reply.id),
        input: { replyId: reply.id },
      });
      accepted += outcome.duplicate ? 0 : 1;
    }
    return accepted;
  };
}
