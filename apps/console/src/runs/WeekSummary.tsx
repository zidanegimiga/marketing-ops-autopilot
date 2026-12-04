import { useQuery } from "@tanstack/react-query";
import type { ConsoleApi } from "../api/console-api.ts";
import buttons from "../shared/buttons.module.css";
import { formatMinutes, formatTime, workflowLabel } from "../shared/format.ts";
import { queryKeys } from "./query-keys.ts";
import styles from "./WeekSummary.module.css";

export interface WeekSummaryProps {
  readonly api: ConsoleApi;
  readonly pollMilliseconds: number;
  readonly onShowDeadLetters: () => void;
}

export function WeekSummary({ api, pollMilliseconds, onShowDeadLetters }: WeekSummaryProps) {
  const summary = useQuery({
    queryKey: queryKeys.summary,
    queryFn: () => api.getSummary(),
    refetchInterval: pollMilliseconds,
  });

  if (summary.isPending) {
    return <section className={styles.summary} aria-busy="true" aria-label="This week" />;
  }
  if (summary.isError) {
    return (
      <section className={styles.summary} aria-label="This week">
        <p role="alert">The week's figures could not be loaded.</p>
      </section>
    );
  }

  const { minutesSaved, workflows, deadLetters, weekStartsAt, timeZone } = summary.data;
  const runs = workflows.reduce(
    (total, counts) => total + counts.running + counts.succeeded + counts.deadLettered,
    0,
  );
  return (
    <section className={styles.summary} aria-label="This week">
      <dl className={styles.figures}>
        <div>
          <dt>Time saved this week</dt>
          <dd>{formatMinutes(minutesSaved)}</dd>
        </div>
        <div>
          <dt>Runs this week</dt>
          <dd>{runs}</dd>
        </div>
        <div>
          <dt>Waiting in dead letters</dt>
          <dd data-alert={deadLetters > 0}>
            {deadLetters}
            {deadLetters > 0 && (
              <button type="button" className={buttons.link} onClick={onShowDeadLetters}>
                Show them
              </button>
            )}
          </dd>
        </div>
      </dl>
      {workflows.length > 0 && (
        <ul className={styles.workflows}>
          {workflows.map((counts) => (
            <li key={counts.workflow}>
              <span className={styles.workflow}>{workflowLabel(counts.workflow)}</span>
              {counts.succeeded} succeeded, {counts.running} running, {counts.deadLettered} failed
            </li>
          ))}
        </ul>
      )}
      <p className={styles.since}>
        Since {formatTime(weekStartsAt, timeZone)}, {placeName(timeZone)} time
      </p>
    </section>
  );
}

// "Africa/Nairobi" reads as "Nairobi".
function placeName(timeZone: string): string {
  return (timeZone.split("/").at(-1) ?? timeZone).replaceAll("_", " ");
}
