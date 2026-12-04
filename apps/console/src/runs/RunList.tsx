import { useInfiniteQuery } from "@tanstack/react-query";
import type { ConsoleApi, Run, RunStatus } from "../api/console-api.ts";
import buttons from "../shared/buttons.module.css";
import { formatDuration, formatTime, workflowLabel } from "../shared/format.ts";
import { StatusText } from "../shared/StatusText.tsx";
import { queryKeys } from "./query-keys.ts";
import styles from "./RunList.module.css";

export interface RunListProps {
  readonly api: ConsoleApi;
  readonly status: RunStatus | null;
  readonly selectedRunId: string | null;
  readonly timeZone: string;
  readonly pollMilliseconds: number;
  readonly onStatusChange: (status: RunStatus | null) => void;
  readonly onSelect: (runId: string) => void;
}

const filters: ReadonlyArray<{ readonly status: RunStatus | null; readonly label: string }> = [
  { status: null, label: "All" },
  { status: "running", label: "Running" },
  { status: "succeeded", label: "Succeeded" },
  { status: "dead_lettered", label: "Dead letters" },
];

const pageSize = 50;

export function RunList(props: RunListProps) {
  const { api, status, selectedRunId, timeZone, pollMilliseconds } = props;
  const runs = useInfiniteQuery({
    queryKey: queryKeys.runs(status),
    queryFn: ({ pageParam }) =>
      api.listRuns({ status: status ?? undefined, before: pageParam, limit: pageSize }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.next ?? undefined,
    // Only while something is still running: finished runs do not change.
    refetchInterval: (query) =>
      query.state.data?.pages.some((page) => page.runs.some((run) => run.status === "running"))
        ? pollMilliseconds
        : false,
  });

  const rows = runs.data?.pages.flatMap((page) => page.runs) ?? [];

  return (
    <section className={styles.list} aria-label="Runs">
      <fieldset className={styles.filters}>
        <legend className={styles.hidden}>Show</legend>
        {filters.map((filter) => (
          <button
            key={filter.label}
            type="button"
            className={styles.filter}
            aria-pressed={filter.status === status}
            onClick={() => props.onStatusChange(filter.status)}
          >
            {filter.label}
          </button>
        ))}
      </fieldset>

      {runs.isPending && <p className={styles.note}>Loading runs...</p>}
      {runs.isError && (
        <p className={styles.note} role="alert">
          The runs could not be loaded.
        </p>
      )}
      {runs.isSuccess && rows.length === 0 && (
        <p className={styles.note}>
          {status === "dead_lettered" ? "No dead letters." : "No runs yet."}
        </p>
      )}

      {rows.length > 0 && (
        <div className={styles.scroll}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Workflow</th>
                <th scope="col">Status</th>
                <th scope="col">Started</th>
                <th scope="col">Took</th>
                <th scope="col">Failure</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((run) => (
                <tr key={run.id} aria-selected={run.id === selectedRunId}>
                  <td>
                    <button
                      type="button"
                      className={styles.open}
                      onClick={() => props.onSelect(run.id)}
                    >
                      {workflowLabel(run.workflow)}
                    </button>
                  </td>
                  <td>
                    <StatusText status={run.status} />
                  </td>
                  <td className={styles.time}>{formatTime(run.startedAt, timeZone)}</td>
                  <td className={styles.time}>{formatDuration(run.startedAt, run.finishedAt)}</td>
                  <td>
                    <span className={styles.failure} title={describeFailure(run) ?? undefined}>
                      {describeFailure(run)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {runs.hasNextPage && (
        <button
          type="button"
          className={buttons.plain}
          disabled={runs.isFetchingNextPage}
          onClick={() => runs.fetchNextPage()}
        >
          {runs.isFetchingNextPage ? "Loading..." : "Show older runs"}
        </button>
      )}
    </section>
  );
}

function describeFailure(run: Run): string | null {
  if (run.failureReason === null) {
    return null;
  }
  return run.failedStep === null ? run.failureReason : `${run.failedStep}: ${run.failureReason}`;
}
