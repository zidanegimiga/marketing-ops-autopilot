import { useQuery } from "@tanstack/react-query";
import type { ConsoleApi } from "../api/console-api.ts";
import { useConsoleView } from "../app/use-console-view.ts";
import buttons from "../shared/buttons.module.css";
import styles from "./ConsolePage.module.css";
import { queryKeys } from "./query-keys.ts";
import { RunDetail } from "./RunDetail.tsx";
import { RunList } from "./RunList.tsx";
import { WeekSummary } from "./WeekSummary.tsx";

export interface ConsolePageProps {
  readonly api: ConsoleApi;
  readonly onSignOut: () => void;
  readonly pollMilliseconds: number;
}

const defaultTimeZone = "Africa/Nairobi";

export function ConsolePage({ api, onSignOut, pollMilliseconds }: ConsolePageProps) {
  const [view, changeView] = useConsoleView();
  // The summary carries the business's time zone; every time on the page uses it.
  const summary = useQuery({ queryKey: queryKeys.summary, queryFn: () => api.getSummary() });
  const timeZone = summary.data?.timeZone ?? defaultTimeZone;

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>
          Halden Roofing <span className={styles.section}>Operations</span>
        </h1>
        <button type="button" className={buttons.link} onClick={onSignOut}>
          Sign out
        </button>
      </header>
      <WeekSummary
        api={api}
        pollMilliseconds={pollMilliseconds}
        onShowDeadLetters={() => changeView({ status: "dead_lettered", run: null })}
      />
      <div className={styles.body} data-detail={view.run !== null}>
        <RunList
          api={api}
          status={view.status}
          selectedRunId={view.run}
          timeZone={timeZone}
          pollMilliseconds={pollMilliseconds}
          onStatusChange={(status) => changeView({ status })}
          onSelect={(run) => changeView({ run })}
        />
        {view.run !== null && (
          <RunDetail
            key={view.run}
            api={api}
            runId={view.run}
            timeZone={timeZone}
            pollMilliseconds={pollMilliseconds}
            onClose={() => changeView({ run: null })}
          />
        )}
      </div>
    </div>
  );
}
