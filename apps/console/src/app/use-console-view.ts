import { useCallback, useEffect, useState } from "react";
import { type RunStatus, runStatuses } from "../api/console-api.ts";

// What the page shows, kept in the URL query so a link or the back button
// brings it back: the selected run and the status filter.
export interface ConsoleView {
  readonly run: string | null;
  readonly status: RunStatus | null;
}

export function readConsoleView(search: string): ConsoleView {
  const query = new URLSearchParams(search);
  const status = query.get("status");
  return {
    run: query.get("run"),
    status: runStatuses.find((known) => known === status) ?? null,
  };
}

export function writeConsoleView(view: ConsoleView): string {
  const query = new URLSearchParams();
  if (view.status !== null) {
    query.set("status", view.status);
  }
  if (view.run !== null) {
    query.set("run", view.run);
  }
  const text = query.toString();
  return text === "" ? window.location.pathname : `?${text}`;
}

export function useConsoleView(): [ConsoleView, (changes: Partial<ConsoleView>) => void] {
  const [view, setView] = useState(() => readConsoleView(window.location.search));

  useEffect(() => {
    const onPopState = () => setView(readConsoleView(window.location.search));
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const change = useCallback((changes: Partial<ConsoleView>) => {
    setView((current) => {
      const next = { ...current, ...changes };
      window.history.pushState(null, "", writeConsoleView(next));
      return next;
    });
  }, []);

  return [view, change];
}
