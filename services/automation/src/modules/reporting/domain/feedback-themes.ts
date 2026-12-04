// One review or support email, as the weekly report counts it.
export interface WeekFeedback {
  readonly sentiment: "negative" | "neutral" | "positive";
  // The topic as people read it, such as "Leak after work".
  readonly topic: string;
  readonly urgent: boolean;
  // Null until someone has responded.
  readonly minutesToFirstResponse: number | null;
}

export interface FeedbackWeek {
  readonly items: number;
  readonly negative: number;
  readonly urgent: number;
  readonly negativeAnswered: number;
  // Over the negative items answered so far. Null when none are.
  readonly medianMinutesToFirstResponse: number | null;
}

export interface FeedbackTheme {
  readonly topic: string;
  readonly thisWeek: number;
  readonly lastWeek: number;
  // Negative items on the topic this week.
  readonly negative: number;
}

export interface FeedbackThemes {
  readonly thisWeek: FeedbackWeek;
  readonly lastWeek: FeedbackWeek;
  // Busiest first, then the most negative.
  readonly themes: readonly FeedbackTheme[];
}

export function buildFeedbackThemes(feedback: {
  readonly thisWeek: readonly WeekFeedback[];
  readonly lastWeek: readonly WeekFeedback[];
}): FeedbackThemes {
  const topics = new Set([...feedback.thisWeek, ...feedback.lastWeek].map(({ topic }) => topic));
  const onTopic = (items: readonly WeekFeedback[], topic: string) =>
    items.filter((item) => item.topic === topic);
  const themes = [...topics]
    .map((topic) => ({
      topic,
      thisWeek: onTopic(feedback.thisWeek, topic).length,
      lastWeek: onTopic(feedback.lastWeek, topic).length,
      negative: onTopic(feedback.thisWeek, topic).filter(isNegative).length,
    }))
    .sort(
      (first, second) =>
        second.thisWeek - first.thisWeek ||
        second.negative - first.negative ||
        second.lastWeek - first.lastWeek ||
        first.topic.localeCompare(second.topic),
    );
  return {
    thisWeek: countWeek(feedback.thisWeek),
    lastWeek: countWeek(feedback.lastWeek),
    themes,
  };
}

function countWeek(items: readonly WeekFeedback[]): FeedbackWeek {
  const negative = items.filter(isNegative);
  const waits = negative.flatMap(({ minutesToFirstResponse }) =>
    minutesToFirstResponse === null ? [] : [minutesToFirstResponse],
  );
  return {
    items: items.length,
    negative: negative.length,
    urgent: items.filter(({ urgent }) => urgent).length,
    negativeAnswered: waits.length,
    medianMinutesToFirstResponse: median(waits),
  };
}

function isNegative(item: WeekFeedback): boolean {
  return item.sentiment === "negative";
}

function median(values: readonly number[]): number | null {
  if (values.length === 0) {
    return null;
  }
  const sorted = [...values].sort((first, second) => first - second);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? (sorted[middle] ?? null)
    : Math.round(((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2);
}
