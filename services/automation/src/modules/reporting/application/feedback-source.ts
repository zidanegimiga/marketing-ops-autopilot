import type { WeekFeedback } from "../domain/feedback-themes.ts";
import type { ReportWeek } from "../domain/report-week.ts";

// Reviews and support emails that arrived in a week, on the business's
// calendar, for the themes and the time to first response.
export interface FeedbackSource {
  listFeedback(week: ReportWeek): Promise<readonly WeekFeedback[]>;
}
