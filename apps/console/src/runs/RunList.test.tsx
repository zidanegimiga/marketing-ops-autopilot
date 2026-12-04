import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { createFakeConsoleApi, sampleRun } from "../testing/fake-console-api.ts";
import { renderWithQueries } from "../testing/render-with-queries.tsx";
import { RunList, type RunListProps } from "./RunList.tsx";

const failedRun = sampleRun({
  id: "run-2",
  status: "dead_lettered",
  startedAt: "2026-12-07T09:00:00.000Z",
  finishedAt: "2026-12-07T09:00:42.000Z",
  failedStep: "create-deal",
  failureReason: "Property 'lead_source' does not exist",
  minutesSaved: 0,
});

function renderList(
  fake: ReturnType<typeof createFakeConsoleApi>,
  props: Partial<RunListProps> = {},
) {
  return renderWithQueries(
    <RunList
      api={fake.api}
      status={null}
      selectedRunId={null}
      timeZone="Africa/Nairobi"
      pollMilliseconds={20}
      onStatusChange={() => {}}
      onSelect={() => {}}
      {...props}
    />,
  );
}

describe("RunList", () => {
  it("lists runs newest first with status, Nairobi start time, duration and failure", async () => {
    renderList(createFakeConsoleApi([sampleRun(), failedRun]));

    const rows = (await screen.findAllByRole("row")).slice(1);
    expect(rows.map((row) => row.textContent)).toEqual([
      "Lead follow-upFailedMon 7 Dec, 12:0042 screate-deal: Property 'lead_source' does not exist",
      "Lead follow-upSucceededMon 7 Dec, 11:0020 s",
    ]);
  });

  it("asks for the chosen status and reports the choice", async () => {
    const fake = createFakeConsoleApi([sampleRun(), failedRun]);
    const onStatusChange = vi.fn();
    renderList(fake, { status: "dead_lettered", onStatusChange });

    expect(
      await screen.findByText("Property 'lead_source' does not exist", { exact: false }),
    ).toBeTruthy();
    expect(fake.listRequests[0]).toMatchObject({ status: "dead_lettered" });
    expect(screen.getByRole("button", { name: "Dead letters" }).getAttribute("aria-pressed")).toBe(
      "true",
    );

    await userEvent.click(screen.getByRole("button", { name: "All" }));
    expect(onStatusChange).toHaveBeenCalledWith(null);
  });

  it("opens a run and marks the selected one", async () => {
    const onSelect = vi.fn();
    renderList(createFakeConsoleApi([sampleRun(), failedRun]), {
      selectedRunId: "run-1",
      onSelect,
    });

    const rows = (await screen.findAllByRole("row")).slice(1);
    expect(rows.map((row) => row.getAttribute("aria-selected"))).toEqual(["false", "true"]);

    await userEvent.click(within(rows[0] as HTMLElement).getByRole("button"));
    expect(onSelect).toHaveBeenCalledWith("run-2");
  });

  it("loads older runs a page at a time", async () => {
    const runs = Array.from({ length: 52 }, (_, index) =>
      sampleRun({
        id: `run-${index}`,
        startedAt: new Date(Date.UTC(2026, 11, 7, 8, index)).toISOString(),
      }),
    );
    renderList(createFakeConsoleApi(runs));

    expect(await screen.findAllByRole("row")).toHaveLength(51);
    await userEvent.click(screen.getByRole("button", { name: "Show older runs" }));

    await waitFor(() => expect(screen.getAllByRole("row")).toHaveLength(53));
    expect(screen.queryByRole("button", { name: "Show older runs" })).toBeNull();
  });

  it("keeps checking while a run is still running, and stops once it finishes", async () => {
    const fake = createFakeConsoleApi([sampleRun({ status: "running", finishedAt: null })]);
    renderList(fake);
    await screen.findByText("Running");

    fake.update("run-1", { status: "succeeded", finishedAt: "2026-12-07T08:00:20.000Z" });

    expect(await screen.findByText("Succeeded")).toBeTruthy();
    // A check already under way when the run finished may still land.
    await new Promise((resolve) => setTimeout(resolve, 100));
    const requests = fake.listRequests.length;
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(fake.listRequests.length).toBe(requests);
  });

  it("says when there are no dead letters", async () => {
    renderList(createFakeConsoleApi([sampleRun()]), { status: "dead_lettered" });

    expect(await screen.findByText("No dead letters.")).toBeTruthy();
  });
});
