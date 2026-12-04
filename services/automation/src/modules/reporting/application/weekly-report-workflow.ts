import { z } from "zod";
import type { Clock } from "../../../shared/clock.ts";
import type { WorkflowDefinition } from "../../runs/application/workflow-definition.ts";
import type { PostedMessage, TeamChat } from "../../team-chat/application/team-chat.ts";
import { buildFeedbackThemes, type WeekFeedback } from "../domain/feedback-themes.ts";
import type { Measurement } from "../domain/measurement.ts";
import { buildReportTable } from "../domain/report-table.ts";
import {
  isCalendarDate,
  lastFullWeek,
  previousWeek,
  type ReportWeek,
  weekStarting,
} from "../domain/report-week.ts";
import type { FeedbackSource } from "./feedback-source.ts";
import type { MarketingSource } from "./marketing-source.ts";
import { buildReportMessage } from "./report-message.ts";
import type { ReportRepository } from "./report-repository.ts";
import type { ReportSheet, ReportSheetUpdate } from "./report-sheet.ts";
import type { WriteSummary } from "./write-summary.ts";

export const weeklyReportWorkflow = "weekly-report";

// Empty from the Monday schedule, which reports the week that just ended. A
// week can be named to report it again, such as after fixing an export.
export const weeklyReportInputSchema = z.object({
  week: z
    .string()
    .refine((week) => isCalendarDate(week) && new Date(`${week}T00:00:00.000Z`).getUTCDay() === 1, {
      error: "must be a Monday, such as 2026-11-30",
    })
    .optional(),
});

export type WeeklyReportInput = z.infer<typeof weeklyReportInputSchema>;

export interface WeeklyReportDependencies {
  readonly sources: readonly MarketingSource[];
  readonly feedback: FeedbackSource;
  readonly reports: ReportRepository;
  readonly writeSummary: WriteSummary;
  readonly teamChat: TeamChat;
  readonly sheet: ReportSheet;
  readonly clock: Clock;
  readonly timeZone: string;
}

interface SourceReading {
  readonly thisWeek: readonly Measurement[];
  readonly lastWeek: readonly Measurement[];
}

interface FeedbackReading {
  readonly thisWeek: readonly WeekFeedback[];
  readonly lastWeek: readonly WeekFeedback[];
}

export function createWeeklyReportWorkflow(
  dependencies: WeeklyReportDependencies,
): WorkflowDefinition<WeeklyReportInput> {
  const { sources, feedback, reports, writeSummary, teamChat, sheet, clock, timeZone } =
    dependencies;
  return {
    name: weeklyReportWorkflow,
    // Pulling five exports into a table and writing it up took a morning.
    minutesSavedPerRun: 180,
    parseInput: (input) => weeklyReportInputSchema.parse(input),
    async execute(input, steps) {
      // Recorded, so a resend on a later day still reports the same week.
      const week = await steps.run(
        "pick-week",
        async (): Promise<ReportWeek> =>
          input.week === undefined ? lastFullWeek(clock.now(), timeZone) : weekStarting(input.week),
      );
      const comparedWith = previousWeek(week);

      const readings: SourceReading[] = [];
      for (const source of sources) {
        readings.push(
          await steps.run(
            `read-${stepName(source.name)}`,
            async (): Promise<SourceReading> => ({
              thisWeek: await source.measure(week),
              lastWeek: await source.measure(comparedWith),
            }),
          ),
        );
      }
      const table = buildReportTable({
        week,
        comparedWith,
        thisWeek: readings.flatMap((reading) => reading.thisWeek),
        lastWeek: readings.flatMap((reading) => reading.lastWeek),
      });

      // Read at report time, so items answered since the week ended count as
      // answered for both weeks.
      const feedbackThemes = buildFeedbackThemes(
        await steps.run(
          "read-feedback",
          async (): Promise<FeedbackReading> => ({
            thisWeek: await feedback.listFeedback(week),
            lastWeek: await feedback.listFeedback(comparedWith),
          }),
        ),
      );

      await steps.run("save-table", async () => {
        await reports.saveTable(table, steps.runId, clock.now());
        return { week: week.start, rows: table.rows.length };
      });
      const outcome = await steps.run("write-summary", () => writeSummary(table));
      await steps.run("save-summary", async () => {
        await reports.saveSummary(week.start, outcome);
        return { status: outcome.status };
      });
      await steps.run(
        "post-report",
        (): Promise<PostedMessage> =>
          teamChat.post("marketing", buildReportMessage(table, outcome, feedbackThemes)),
      );
      // After the post, so the sheet being down never holds up the message.
      // Every stored week is written, so the sheet matches the stored reports.
      await steps.run(
        "update-sheet",
        async (): Promise<ReportSheetUpdate> => sheet.replaceRows(await reports.listTables()),
      );
    },
  };
}

// "Google Ads" becomes "google-ads".
function stepName(sourceName: string): string {
  return sourceName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}
