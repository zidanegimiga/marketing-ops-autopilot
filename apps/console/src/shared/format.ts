import type { RunStatus } from "../api/console-api.ts";

const workflowLabels: Readonly<Record<string, string>> = {
  "lead-follow-up": "Lead follow-up",
  "send-lead-reply": "Send lead reply",
  "escalate-lead-reply": "Escalate lead reply",
};

export function workflowLabel(workflow: string): string {
  const known = workflowLabels[workflow];
  if (known !== undefined) {
    return known;
  }
  const words = workflow.replaceAll("-", " ");
  return `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
}

export const statusLabels: Readonly<Record<RunStatus, string>> = {
  running: "Running",
  succeeded: "Succeeded",
  dead_lettered: "Failed",
};

export function formatMinutes(minutes: number): string {
  if (minutes < 60) {
    return `${minutes} min`;
  }
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

// In the business's time zone, so everyone sees the same clock.
export function formatTime(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

export function formatDuration(startedAt: string, finishedAt: string | null): string {
  if (finishedAt === null) {
    return "";
  }
  const seconds = Math.max(0, Math.round((Date.parse(finishedAt) - Date.parse(startedAt)) / 1000));
  if (seconds < 60) {
    return `${seconds} s`;
  }
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return rest === 0 ? `${minutes} min` : `${minutes} min ${rest} s`;
}

export function formatJson(value: unknown): string {
  return JSON.stringify(value, null, 2) ?? "null";
}
