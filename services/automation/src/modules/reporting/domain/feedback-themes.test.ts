import { describe, expect, it } from "vitest";
import { buildFeedbackThemes, type WeekFeedback } from "./feedback-themes.ts";

const item = (overrides: Partial<WeekFeedback>): WeekFeedback => ({
  sentiment: "neutral",
  topic: "Pricing",
  urgent: false,
  minutesToFirstResponse: null,
  ...overrides,
});

const leak = (minutesToFirstResponse: number | null, urgent = false) =>
  item({ sentiment: "negative", topic: "Leak after work", urgent, minutesToFirstResponse });

describe("buildFeedbackThemes", () => {
  it("counts each week and the median wait for an answer to negative items", () => {
    const themes = buildFeedbackThemes({
      thisWeek: [
        leak(30),
        leak(200, true),
        leak(90),
        leak(null),
        item({ sentiment: "positive", topic: "Praise" }),
      ],
      lastWeek: [leak(100), leak(300), item({})],
    });

    expect(themes.thisWeek).toEqual({
      items: 5,
      negative: 4,
      urgent: 1,
      negativeAnswered: 3,
      medianMinutesToFirstResponse: 90,
    });
    expect(themes.lastWeek).toMatchObject({ items: 3, medianMinutesToFirstResponse: 200 });
  });

  it("lists topics busiest first, then the most negative, with last week beside them", () => {
    const themes = buildFeedbackThemes({
      thisWeek: [
        item({ topic: "Pricing" }),
        item({ topic: "Delay", sentiment: "negative" }),
        item({ topic: "Praise", sentiment: "positive" }),
        item({ topic: "Praise", sentiment: "positive" }),
      ],
      lastWeek: [item({ topic: "Workmanship" }), item({ topic: "Pricing" })],
    });

    expect(themes.themes).toEqual([
      { topic: "Praise", thisWeek: 2, lastWeek: 0, negative: 0 },
      { topic: "Delay", thisWeek: 1, lastWeek: 0, negative: 1 },
      { topic: "Pricing", thisWeek: 1, lastWeek: 1, negative: 0 },
      { topic: "Workmanship", thisWeek: 0, lastWeek: 1, negative: 0 },
    ]);
  });

  it("has no median when no negative item has been answered", () => {
    const themes = buildFeedbackThemes({ thisWeek: [leak(null)], lastWeek: [] });

    expect(themes.thisWeek.medianMinutesToFirstResponse).toBeNull();
    expect(themes.lastWeek).toEqual({
      items: 0,
      negative: 0,
      urgent: 0,
      negativeAnswered: 0,
      medianMinutesToFirstResponse: null,
    });
    expect(themes.themes).toEqual([
      { topic: "Leak after work", thisWeek: 1, lastWeek: 0, negative: 1 },
    ]);
  });
});
