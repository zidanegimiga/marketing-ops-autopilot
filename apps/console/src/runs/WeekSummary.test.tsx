import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { createFakeConsoleApi } from "../testing/fake-console-api.ts";
import { renderWithQueries } from "../testing/render-with-queries.tsx";
import { WeekSummary } from "./WeekSummary.tsx";

describe("WeekSummary", () => {
  it("shows time saved, runs and dead letters for the week in Nairobi time", async () => {
    const fake = createFakeConsoleApi([], {
      minutesSaved: 205,
      deadLetters: 2,
      workflows: [
        { workflow: "lead-follow-up", running: 1, succeeded: 8, deadLettered: 2 },
        { workflow: "send-lead-reply", running: 0, succeeded: 3, deadLettered: 0 },
      ],
    });
    const onShowDeadLetters = vi.fn();
    renderWithQueries(
      <WeekSummary
        api={fake.api}
        pollMilliseconds={60_000}
        onShowDeadLetters={onShowDeadLetters}
      />,
    );

    expect(await screen.findByText("3 h 25 min")).toBeTruthy();
    expect(screen.getByText("14")).toBeTruthy();
    expect(screen.getByText("8 succeeded, 1 running, 2 failed", { exact: false })).toBeTruthy();
    expect(screen.getByText("Since Mon 7 Dec, 00:00, Nairobi time")).toBeTruthy();

    await userEvent.click(screen.getByRole("button", { name: "Show them" }));
    expect(onShowDeadLetters).toHaveBeenCalled();
  });

  it("offers nothing to show when there are no dead letters", async () => {
    const fake = createFakeConsoleApi();
    renderWithQueries(
      <WeekSummary api={fake.api} pollMilliseconds={60_000} onShowDeadLetters={() => {}} />,
    );

    expect(await screen.findByText("0 min")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Show them" })).toBeNull();
  });
});
