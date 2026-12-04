import type { ContentDraftRepository } from "../modules/content/application/content-draft-repository.ts";
import { createDraftChannel } from "../modules/content/application/draft-channel.ts";
import { createFindExamples } from "../modules/content/application/find-examples.ts";
import type { PostScheduler } from "../modules/content/application/post-scheduler.ts";
import { createRepurposeContentWorkflow } from "../modules/content/application/repurpose-content-workflow.ts";
import { createReviewContentDraftWorkflow } from "../modules/content/application/review-content-draft-workflow.ts";
import { allChannelBriefs } from "../modules/content/domain/channel-briefs.ts";
import { linkedInPostingSchedule } from "../modules/content/domain/posting-slots.ts";
import type { Crm } from "../modules/crm/application/crm.ts";
import type { EmailSender } from "../modules/email/application/email-sender.ts";
import type { KnowledgeBase } from "../modules/knowledge/application/knowledge-base.ts";
import { haldenSalesTeam } from "../modules/leads/adapters/static/halden-sales-team.ts";
import { haldenServiceAreas } from "../modules/leads/adapters/static/halden-service-areas.ts";
import { createDraftReply } from "../modules/leads/application/draft-reply.ts";
import { createLeadFollowUpWorkflow } from "../modules/leads/application/lead-follow-up-workflow.ts";
import { createReadEnquiry } from "../modules/leads/application/read-enquiry.ts";
import { createEnrichLead, leadEnrichmentHandlers } from "../modules/leads/domain/enrich-lead.ts";
import type { GenerateStructured } from "../modules/models/application/generate-structured.ts";
import { createEscalateLeadReplyWorkflow } from "../modules/replies/application/escalate-lead-reply-workflow.ts";
import type { LeadReplyRepository } from "../modules/replies/application/lead-reply-repository.ts";
import { createSendLeadReplyWorkflow } from "../modules/replies/application/send-lead-reply-workflow.ts";
import { createReplyTracking } from "../modules/replies/application/track-replies.ts";
import type { MarketingSource } from "../modules/reporting/application/marketing-source.ts";
import type { ReportRepository } from "../modules/reporting/application/report-repository.ts";
import type { ReportSheet } from "../modules/reporting/application/report-sheet.ts";
import { createWeeklyReportWorkflow } from "../modules/reporting/application/weekly-report-workflow.ts";
import { createWriteSummary } from "../modules/reporting/application/write-summary.ts";
import type { WorkflowDefinition } from "../modules/runs/application/workflow-definition.ts";
import { createFeedbackReportSource } from "../modules/support/adapters/report/feedback-report-source.ts";
import { createClassifyFeedback } from "../modules/support/application/classify-feedback.ts";
import { createDraftSupportReply } from "../modules/support/application/draft-support-reply.ts";
import type { FeedbackRepository } from "../modules/support/application/feedback-repository.ts";
import { createFindSupportSources } from "../modules/support/application/find-support-sources.ts";
import { createRespondToFeedbackWorkflow } from "../modules/support/application/respond-to-feedback-workflow.ts";
import { createTriageFeedbackWorkflow } from "../modules/support/application/triage-feedback-workflow.ts";
import type { TeamChat } from "../modules/team-chat/application/team-chat.ts";
import type { Clock } from "../shared/clock.ts";
import type { LeadStrategies } from "./lead-strategy-registry.ts";

export interface WorkflowDependencies {
  readonly generateStructured: GenerateStructured;
  readonly leadStrategies: LeadStrategies;
  readonly crm: Crm;
  readonly teamChat: TeamChat;
  readonly emailSender: EmailSender;
  readonly leadReplies: LeadReplyRepository;
  readonly escalationMinutes: number;
  readonly marketingSources: readonly MarketingSource[];
  readonly reports: ReportRepository;
  readonly reportSheet: ReportSheet;
  readonly knowledge: KnowledgeBase;
  readonly contentDrafts: ContentDraftRepository;
  readonly postScheduler: PostScheduler;
  readonly feedback: FeedbackRepository;
  readonly timeZone: string;
  readonly clock: Clock;
}

// The workflows the service runs. Each workflow module adds its definition
// here, built from the adapters it needs.
export function createWorkflowDefinitions({
  generateStructured,
  leadStrategies,
  crm,
  teamChat,
  emailSender,
  leadReplies,
  escalationMinutes,
  marketingSources,
  reports,
  reportSheet,
  knowledge,
  contentDrafts,
  postScheduler,
  feedback,
  timeZone,
  clock,
}: WorkflowDependencies): WorkflowDefinition[] {
  const salesLead = haldenSalesTeam.reps.find(({ id }) => id === haldenSalesTeam.leadRepId);
  if (salesLead === undefined) {
    throw new Error("The sales team has no member for its leadRepId");
  }
  return [
    createLeadFollowUpWorkflow({
      readEnquiry: createReadEnquiry(generateStructured),
      enrichLead: createEnrichLead(leadEnrichmentHandlers(haldenServiceAreas)),
      scoring: leadStrategies.scoring,
      routing: leadStrategies.routing,
      team: haldenSalesTeam,
      draftReply: createDraftReply(generateStructured),
      crm,
      teamChat,
      replies: createReplyTracking({ repository: leadReplies, clock, escalationMinutes }),
    }),
    createSendLeadReplyWorkflow({ repository: leadReplies, emailSender, teamChat, clock }),
    createEscalateLeadReplyWorkflow({
      repository: leadReplies,
      teamChat,
      clock,
      salesLead: { id: salesLead.id, name: salesLead.name },
    }),
    createWeeklyReportWorkflow({
      sources: marketingSources,
      feedback: createFeedbackReportSource(feedback, timeZone),
      reports,
      writeSummary: createWriteSummary(generateStructured),
      teamChat,
      sheet: reportSheet,
      clock,
      timeZone,
    }),
    createRepurposeContentWorkflow({
      briefs: allChannelBriefs,
      findExamples: createFindExamples(knowledge),
      draftChannel: createDraftChannel(generateStructured),
      drafts: contentDrafts,
      teamChat,
      clock,
    }),
    createReviewContentDraftWorkflow({
      drafts: contentDrafts,
      knowledge,
      teamChat,
      scheduler: postScheduler,
      postingSchedule: linkedInPostingSchedule,
      clock,
      timeZone,
    }),
    createTriageFeedbackWorkflow({
      classify: createClassifyFeedback(generateStructured),
      findSources: createFindSupportSources(knowledge),
      draftReply: createDraftSupportReply(generateStructured),
      crm,
      feedback,
      teamChat,
      clock,
      timeZone,
    }),
    createRespondToFeedbackWorkflow({ feedback, emailSender, teamChat, clock }),
  ];
}
