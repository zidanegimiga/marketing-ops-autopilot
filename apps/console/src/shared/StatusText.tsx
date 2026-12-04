import type { RunStatus } from "../api/console-api.ts";
import { statusLabels } from "./format.ts";
import styles from "./StatusText.module.css";

export function StatusText({ status }: { readonly status: RunStatus | "failed" }) {
  const tone = status === "dead_lettered" || status === "failed" ? "failed" : status;
  const label = status === "failed" ? "Failed" : statusLabels[status];
  return (
    <span className={styles.status} data-tone={tone}>
      <span className={styles.dot} aria-hidden="true" />
      {label}
    </span>
  );
}
