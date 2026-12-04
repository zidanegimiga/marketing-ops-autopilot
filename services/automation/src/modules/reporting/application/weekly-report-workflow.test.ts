import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { createFixedClock } from "../../../shared/clock.ts";
import { createGenerateStructured } from "../../models/application/generate-structured.ts";
import { createScriptedModelProvider } from "../../models/testing/scripted-model-provider.ts";
import { permanentFailure, transientFailure } from "../../runs/domain/step-failure.ts";
import { createRecordingStepRunner } from "../../runs/testing/recording-step-runner.ts";
import { createRecordingTeamChat } from "../../team-chat/testing/recording-team-chat.ts";
import { createExportFolderSource } from "../adapters/exports/export-folder-source.ts";
import { exportFormats } from "../adapters/exports/export-formats.ts";
import { createInMemoryReportRepository } from "../adapters/in-memory/in-memory-report-repository.ts";
import type { WeekFeedback } from "../domain/feedback-themes.ts";
import type { FeedbackSource } from "./feedback-source.ts";
import type { MarketingSource } from "./marketing-source.ts";
import type { ReportSheet } from "./report-sheet.ts";
import { createWeeklyReportWorkflow } from "./weekly-report-workflow.ts";
import { createWriteSummary } from "./write-summary.ts";

const sampleExports = fileURLToPath(
  new URL("../../../../../../fixtures/marketing-exports", import.meta.url),
);
// Monday 7 December 2026, 07:00 in Nairobi.
const mondayMorning = new Date("2026-12-07T04:00:00.000Z");

const answer = {
  headlineNote: "Storm searches picked up.",
  highlights: [
    { row: "google_ads leads", note: "The storm repair campaign is working." },
    { row: "organic_search leads", note: "Search keeps bringing steady work." },
  ],
  watchNote: "Meta leads cost more to win.",
};

interface Options {
  readonly sources?: MarketingSource[];
  readonly answers?: object[];
  readonly sheet?: ReportSheet;
  readonly feedback?: FeedbackSource;
}

const leakAnswered = (minutesToFirstResponse: number | null): WeekFeedback => ({
  sentiment: "negative",
  topic: "Leak after work",
  urgent: false,
  minutesToFirstResponse,
});

// Two negative items in the reported week, one in the week before.
const sampleFeedback: FeedbackSource = {
  listFeedback: async (week) =>
    week.start === "2026-11-30" ? [leakAnswered(136), leakAnswered(null)] : [leakAnswered(300)],
};

function buildWorkflow({ sources, answers = [], sheet, feedback }: Options = {}) {
  const reports = createInMemoryReportRepository();
  const { chat, posts } = createRecordingTeamChat();
  const sheetWrites: string[][] = [];
  const recordingSheet: ReportSheet = {
    async replaceRows(tables) {
      sheetWrites.push(tables.map((table) => table.week.start));
      return { status: "written", rows: tables.reduce((sum, table) => sum + table.rows.length, 0) };
    },
  };
  const provider = createScriptedModelProvider(
    (answers.length === 0 ? [answer] : answers).map((answer) => JSON.stringify(answer)),
  );
  const workflow = createWeeklyReportWorkflow({
    sources:
      sources ?? exportFormats.map((format) => createExportFolderSource(sampleExports, format)),
    feedback: feedback ?? sampleFeedback,
    reports,
    writeSummary: createWriteSummary(createGenerateStructured(provider)),
    teamChat: chat,
    sheet: sheet ?? recordingSheet,
    clock: createFixedClock(mondayMorning),
    timeZone: "Africa/Nairobi",
  });
  return { workflow, reports, posts, sheetWrites };
}

describe("weekly report workflow", () => {
  it("reports the week that just ended from every source, saves it and posts it", async () => {
    const { workflow, reports, posts } = buildWorkflow();
    const { steps, outputs } = createRecordingStepRunner("run-7");

    await workflow.execute(workflow.parseInput({}), steps);

    expect([...outputs.keys()]).toEqual([
      "pick-week",
      "read-ga4",
      "read-google-ads",
      "read-meta-ads",
      "read-hubspot",
      "read-brevo",
      "read-feedback",
      "save-table",
      "write-summary",
      "save-summary",
      "post-report",
      "update-sheet",
    ]);
    expect(outputs.get("pick-week")).toEqual({ start: "2026-11-30", end: "2026-12-06" });
    const stored = await reports.find("2026-11-30");
    expect(stored).toMatchObject({
      runId: "run-7",
      summary: {
        status: "written",
        summary: {
          headlineNote: "Storm searches picked up.",
          highlights: [
            {
              channel: "google_ads",
              metric: "leads",
              note: "The storm repair campaign is working.",
            },
            {
              channel: "organic_search",
              metric: "leads",
              note: "Search keeps bringing steady work.",
            },
          ],
          watch: {
            channel: "meta_ads",
            metric: "cost_per_lead",
            note: "Meta leads cost more to win.",
          },
        },
      },
    });
    expect(stored?.table.rows).toContainEqual({
      channel: "all",
      metric: "leads",
      thisWeek: 37,
      lastWeek: 28,
      changePercent: 32.1,
    });
    expect(posts).toEqual([
      {
        destination: "marketing",
        message: expect.objectContaining({
          headline: "Weekly marketing report, 30 November to 6 December 2026",
          summary: "Leads: 37, up 32.1% on last week. Storm searches picked up.",
        }),
      },
    ]);
    expect(posts[0]?.message.sections).toContainEqual({
      title: "Customer feedback",
      text: [
        "2 reviews and support emails, 2 negative. Last week: 1, 1 negative.",
        "First response to negative items: 2 hours 16 minutes at the median, 1 of 2 answered. Last week: 5 hours.",
      ].join("\n"),
    });
  });

  it("reports a named week, such as one reported again after fixing an export", async () => {
    const { workflow } = buildWorkflow();
    const { steps, outputs } = createRecordingStepRunner();

    await workflow.execute(workflow.parseInput({ week: "2026-11-23" }), steps);

    expect(outputs.get("pick-week")).toEqual({ start: "2026-11-23", end: "2026-11-29" });
  });

  it("posts the figures without a summary when the model's answer is not usable", async () => {
    const unusable = {
      headlineNote: "Quiet week.",
      highlights: [{ row: "email cost_per_lead", note: "Not in the table." }],
    };
    const { workflow, reports, posts } = buildWorkflow({ answers: [unusable, unusable] });
    const { steps } = createRecordingStepRunner();

    await workflow.execute(workflow.parseInput({}), steps);

    expect((await reports.find("2026-11-30"))?.summary).toMatchObject({ status: "withheld" });
    expect(posts[0]?.message.sections[0]?.title).toBe("Summary left out");
  });

  it("stops at the source whose export cannot be read, before anything is saved or posted", async () => {
    const broken: MarketingSource = {
      name: "Google Ads",
      measure: async () => {
        throw permanentFailure("No Google Ads export for the week of 2026-11-30");
      },
    };
    const { workflow, reports, posts } = buildWorkflow({ sources: [broken] });
    const { steps, outputs } = createRecordingStepRunner();

    await expect(workflow.execute(workflow.parseInput({}), steps)).rejects.toThrow(
      "No Google Ads export",
    );
    expect([...outputs.keys()]).toEqual(["pick-week"]);
    await expect(reports.find("2026-11-30")).resolves.toBeUndefined();
    expect(posts).toEqual([]);
  });

  it("copies every stored week to the sheet after posting, oldest first", async () => {
    const { workflow, sheetWrites } = buildWorkflow();

    await workflow.execute(
      workflow.parseInput({ week: "2026-11-30" }),
      createRecordingStepRunner().steps,
    );
    await workflow.execute(
      workflow.parseInput({ week: "2026-11-23" }),
      createRecordingStepRunner().steps,
    );

    expect(sheetWrites).toEqual([["2026-11-30"], ["2026-11-23", "2026-11-30"]]);
  });

  it("has posted the report when the sheet cannot be updated, so only the sheet is resent", async () => {
    const down: ReportSheet = {
      replaceRows: async () => {
        throw transientFailure("Google Sheets is not reachable");
      },
    };
    const { workflow, posts } = buildWorkflow({ sheet: down });
    const { steps, outputs } = createRecordingStepRunner();

    await expect(workflow.execute(workflow.parseInput({}), steps)).rejects.toThrow(
      "Google Sheets is not reachable",
    );
    expect(posts).toHaveLength(1);
    expect(outputs.has("post-report")).toBe(true);
  });

  it.each(["2026-12-01", "last week"])("refuses %s as the week to report", (week) => {
    const { workflow } = buildWorkflow();

    expect(() => workflow.parseInput({ week })).toThrow("must be a Monday");
  });
});
