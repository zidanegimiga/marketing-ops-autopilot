import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { createFakeConsoleApi, sampleRun } from "../testing/fake-console-api.ts";
import { renderWithQueries } from "../testing/render-with-queries.tsx";
import { RunDetail } from "./RunDetail.tsx";

const failedRun = sampleRun({
  id: "run-2",
  status: "dead_lettered",
  failedStep: "create-deal",
  failureReason: "Property 'lead_source' does not exist",
  minutesSaved: 0,
  input: { source: "website_form", message: "Storm damage in South B" },
  steps: [
    {
      name: "read-enquiry",
      status: "succeeded",
      attempts: 1,
      lastError: null,
      output: { urgent: true },
    },
    {
      name: "create-deal",
      status: "failed",
      attempts: 3,
      lastError: "HubSpot did not answer",
      output: null,
    },
  ],
});

function renderDetail(
  fake: ReturnType<typeof createFakeConsoleApi>,
  runId = "run-2",
  onClose = () => {},
) {
  return renderWithQueries(
    <RunDetail
      api={fake.api}
      runId={runId}
      timeZone="Africa/Nairobi"
      pollMilliseconds={20}
      onClose={onClose}
    />,
  );
}

describe("RunDetail", () => {
  it("shows the failure, every step with its attempts and error, and the input", async () => {
    renderDetail(createFakeConsoleApi([failedRun]));

    expect(await screen.findByRole("heading", { name: "Lead follow-up" })).toBeTruthy();
    const failure = screen.getByRole("region", { name: "Failure" });
    expect(failure.textContent).toContain(
      "Failed at create-deal: Property 'lead_source' does not exist",
    );
    expect(screen.getByText("3 attempts")).toBeTruthy();
    expect(screen.getByText("HubSpot did not answer")).toBeTruthy();
    expect(screen.getByText(/"message": "Storm damage in South B"/)).toBeTruthy();
  });

  it("resends a dead letter once and follows it to the end", async () => {
    const fake = createFakeConsoleApi([failedRun]);
    renderDetail(fake);

    await userEvent.click(await screen.findByRole("button", { name: "Resend" }));

    expect(fake.resent).toEqual(["run-2"]);
    expect(await screen.findByText("Running")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Resend" })).toBeNull();

    fake.update("run-2", {
      status: "succeeded",
      minutesSaved: 25,
      finishedAt: "2026-12-07T08:05:00.000Z",
    });
    expect(await screen.findByText("25 min")).toBeTruthy();
    const header = screen.getByRole("heading", { name: "Lead follow-up" }).parentElement;
    expect(header?.textContent).toContain("Succeeded");
  });

  it("explains when someone else already resent the run", async () => {
    const fake = createFakeConsoleApi([failedRun]);
    renderDetail(fake);
    const resend = await screen.findByRole("button", { name: "Resend" });
    fake.update("run-2", { status: "running" });

    await userEvent.click(resend);

    expect((await screen.findByRole("alert")).textContent).toContain(
      "no longer in the dead letters",
    );
  });

  it("offers no Resend for a run that succeeded", async () => {
    renderDetail(createFakeConsoleApi([sampleRun()]), "run-1");

    expect(await screen.findByText("Succeeded")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Resend" })).toBeNull();
  });

  it("says when the run does not exist, and closes", async () => {
    const onClose = vi.fn();
    renderDetail(createFakeConsoleApi(), "run-404", onClose);

    expect((await screen.findByRole("alert")).textContent).toBe("There is no run with this id.");
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalled();
  });
});
