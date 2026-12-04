import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type ConsoleApi, ConsoleApiError } from "../api/console-api.ts";
import buttons from "../shared/buttons.module.css";
import { formatDuration, formatJson, formatTime, workflowLabel } from "../shared/format.ts";
import { StatusText } from "../shared/StatusText.tsx";
import { queryKeys } from "./query-keys.ts";
import styles from "./RunDetail.module.css";

export interface RunDetailProps {
  readonly api: ConsoleApi;
  readonly runId: string;
  readonly timeZone: string;
  readonly pollMilliseconds: number;
  readonly onClose: () => void;
}

export function RunDetail({ api, runId, timeZone, pollMilliseconds, onClose }: RunDetailProps) {
  const queryClient = useQueryClient();
  const detail = useQuery({
    queryKey: queryKeys.run(runId),
    queryFn: () => api.getRun(runId),
    refetchInterval: (query) =>
      query.state.data?.run.status === "running" ? pollMilliseconds : false,
  });
  const resend = useMutation({
    mutationFn: () => api.resendRun(runId),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.run(runId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.allRuns }),
        queryClient.invalidateQueries({ queryKey: queryKeys.summary }),
      ]),
  });

  return (
    <aside className={styles.detail} aria-label="Run">
      <button type="button" className={`${buttons.link} ${styles.close}`} onClick={onClose}>
        Close
      </button>

      {detail.isPending && <p className={styles.note}>Loading the run...</p>}
      {detail.isError && (
        <p className={styles.note} role="alert">
          {detail.error instanceof ConsoleApiError && detail.error.status === 404
            ? "There is no run with this id."
            : "The run could not be loaded."}
        </p>
      )}

      {detail.isSuccess &&
        (() => {
          const { run, steps } = detail.data;
          return (
            <>
              <header className={styles.header}>
                <h2 className={styles.title}>{workflowLabel(run.workflow)}</h2>
                <StatusText status={run.status} />
              </header>

              <dl className={styles.facts}>
                <dt>Started</dt>
                <dd>{formatTime(run.startedAt, timeZone)}</dd>
                <dt>Took</dt>
                <dd>{formatDuration(run.startedAt, run.finishedAt) || "Still running"}</dd>
                <dt>Time saved</dt>
                <dd>{run.status === "succeeded" ? `${run.minutesSaved} min` : "None yet"}</dd>
                <dt>Trigger</dt>
                <dd className={styles.code}>{run.triggerKey}</dd>
                <dt>Run id</dt>
                <dd className={styles.code}>{run.id}</dd>
              </dl>

              {run.status === "dead_lettered" && (
                <section className={styles.failure} aria-label="Failure">
                  <p>
                    {run.failedStep === null ? (
                      "Failed"
                    ) : (
                      <>
                        Failed at <strong>{run.failedStep}</strong>
                      </>
                    )}
                    : {run.failureReason}
                  </p>
                  <p className={styles.help}>
                    Fix the cause, then resend. Steps that already succeeded are skipped, so nothing
                    is created twice.
                  </p>
                  <button
                    type="button"
                    className={buttons.primary}
                    disabled={resend.isPending}
                    onClick={() => resend.mutate()}
                  >
                    {resend.isPending ? "Resending..." : "Resend"}
                  </button>
                </section>
              )}

              {resend.isError && (
                <p className={styles.alert} role="alert">
                  {resend.error instanceof ConsoleApiError && resend.error.status === 409
                    ? "This run is no longer in the dead letters; someone may have resent it."
                    : "The resend did not go through. Try again."}
                </p>
              )}

              <section aria-label="Steps">
                <h3 className={styles.subtitle}>Steps</h3>
                {steps.length === 0 ? (
                  <p className={styles.note}>No steps have run.</p>
                ) : (
                  <ol className={styles.steps}>
                    {steps.map((step) => (
                      <li key={step.name}>
                        <div className={styles.step}>
                          <span className={styles.stepName}>{step.name}</span>
                          <StatusText status={step.status === "failed" ? "failed" : "succeeded"} />
                          {step.attempts > 1 && (
                            <span className={styles.note}>{step.attempts} attempts</span>
                          )}
                        </div>
                        {step.lastError !== null && (
                          <p className={styles.error}>{step.lastError}</p>
                        )}
                        {step.status === "succeeded" && step.output !== null && (
                          <details>
                            <summary>Output</summary>
                            <pre className={styles.json}>{formatJson(step.output)}</pre>
                          </details>
                        )}
                      </li>
                    ))}
                  </ol>
                )}
              </section>

              <details>
                <summary>Input</summary>
                <pre className={styles.json}>{formatJson(run.input)}</pre>
              </details>
            </>
          );
        })()}
    </aside>
  );
}
