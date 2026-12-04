import { describe, expect, it } from "vitest";
import { createGenerateStructured } from "../../models/application/generate-structured.ts";
import type { ModelProvider } from "../../models/application/model-provider.ts";
import { createScriptedModelProvider } from "../../models/testing/scripted-model-provider.ts";
import { transientFailure } from "../../runs/domain/step-failure.ts";
import type { ReportTable } from "../domain/report-table.ts";
import { sampleTable } from "../testing/report-repository-contract.ts";
import { createWriteSummary, describeTable } from "./write-summary.ts";

const good = {
  headlineNote: "Storm searches drove the rise.",
  highlights: [
    { row: "google_ads spend", note: "More went on storm repair ads." },
    { row: "email open_rate", note: "Opens held steady." },
  ],
};

const withDigits = {
  ...good,
  highlights: [
    { row: "google_ads spend", note: "Spend went 13% higher." },
    { row: "email open_rate", note: "Opens held steady." },
  ],
};

// A week where Meta Ads lost leads, so it is the row worth a look.
const slowTable: ReportTable = {
  ...sampleTable,
  rows: [
    ...sampleTable.rows,
    { channel: "meta_ads", metric: "leads", thisWeek: 4, lastWeek: 8, changePercent: -50 },
  ],
};

function writeSummaryAnswering(...answers: object[]) {
  const provider = createScriptedModelProvider(answers.map((answer) => JSON.stringify(answer)));
  return { writeSummary: createWriteSummary(createGenerateStructured(provider)), provider };
}

describe("writing the report summary", () => {
  it("gives the model the totals, the rows it can pick and the row worth a look", async () => {
    const { writeSummary, provider } = writeSummaryAnswering({
      ...good,
      watchNote: "Check the Meta audience.",
    });

    await writeSummary(slowTable);

    expect(provider.requests[0]?.messages.at(-1)?.content).toBe(describeTable(slowTable));
    expect(describeTable(slowTable).split("\n").slice(2)).toEqual([
      "Whole business:",
      "Metric | This week | Last week | Change",
      "",
      "Rows you can pick:",
      "Row | This week | Last week | Change",
      "google_ads spend | KES 57,926 | KES 51,403 | +12.7%",
      "email open_rate | 35.5% | 36% | -1.4%",
      "meta_ads leads | 4 | 8 | -50%",
      "",
      "Worth a look: meta_ads leads. Write watchNote about it.",
    ]);
  });

  it("lets the model pick only rows the table can report", async () => {
    const { writeSummary, provider } = writeSummaryAnswering(good);

    await writeSummary(sampleTable);

    expect(JSON.stringify(provider.requests[0]?.responseSchema)).toContain(
      '"enum":["google_ads spend","email open_rate"]',
    );
  });

  it("keeps a summary without problems, with the row worth a look from the table", async () => {
    const { writeSummary } = writeSummaryAnswering({
      ...good,
      watchNote: "Check the Meta audience.",
    });

    await expect(writeSummary(slowTable)).resolves.toEqual({
      status: "written",
      summary: {
        headlineNote: "Storm searches drove the rise.",
        highlights: [
          { channel: "google_ads", metric: "spend", note: "More went on storm repair ads." },
          { channel: "email", metric: "open_rate", note: "Opens held steady." },
        ],
        watch: { channel: "meta_ads", metric: "leads", note: "Check the Meta audience." },
      },
      model: "scripted-model",
      attempts: 1,
      dropped: [],
    });
  });

  it("says each row once, leaving out repeats and the row worth a look", async () => {
    const { writeSummary } = writeSummaryAnswering({
      headlineNote: "Fewer Meta leads.",
      highlights: [
        { row: "google_ads spend", note: "Storm ads ran all week." },
        { row: "meta_ads leads", note: "Meta slowed." },
        { row: "google_ads spend", note: "Said again." },
      ],
      watchNote: "Check the Meta audience.",
    });

    const outcome = await writeSummary(slowTable);

    expect(outcome.status === "written" && outcome.summary.highlights).toEqual([
      { channel: "google_ads", metric: "spend", note: "Storm ads ran all week." },
    ]);
  });

  it("asks once more, listing the problems", async () => {
    const { writeSummary, provider } = writeSummaryAnswering(withDigits, good);

    const outcome = await writeSummary(sampleTable);

    expect(outcome).toMatchObject({ status: "written", attempts: 2, dropped: [] });
    expect(provider.requests[1]?.messages.at(-1)?.content).toContain(
      "- the highlight 1 note has digits; figures are added from the table",
    );
  });

  it("empties notes still wrong after the second try and keeps the rest", async () => {
    const { writeSummary } = writeSummaryAnswering(withDigits, withDigits);

    await expect(writeSummary(sampleTable)).resolves.toMatchObject({
      status: "written",
      summary: {
        highlights: [
          { channel: "google_ads", metric: "spend", note: "" },
          { channel: "email", metric: "open_rate", note: "Opens held steady." },
        ],
      },
      dropped: ["the highlight 1 note has digits; figures are added from the table"],
    });
  });

  it("withholds the summary when the model's answer is never usable JSON", async () => {
    const { writeSummary } = writeSummaryAnswering(
      { headlineNote: "Quiet.", highlights: [{ row: "referral leads", note: "One more." }] },
      { headlineNote: "Quiet." },
    );

    await expect(writeSummary(sampleTable)).resolves.toMatchObject({
      status: "withheld",
      problems: [expect.stringContaining("the model's answer could not be used")],
    });
  });

  it("withholds the summary without asking when no channel row can be reported", async () => {
    const { writeSummary, provider } = writeSummaryAnswering();

    await expect(
      writeSummary({ ...sampleTable, rows: sampleTable.rows.slice(2) }),
    ).resolves.toMatchObject({ status: "withheld", attempts: 0 });
    expect(provider.requests).toEqual([]);
  });

  it("fails the step when the model cannot be reached, so it is tried again", async () => {
    const unreachable: ModelProvider = {
      provider: "scripted",
      model: "scripted-model",
      complete: () => Promise.reject(transientFailure("Ollama did not answer")),
    };
    const writeSummary = createWriteSummary(createGenerateStructured(unreachable));

    await expect(writeSummary(sampleTable)).rejects.toThrow("Ollama did not answer");
  });
});
