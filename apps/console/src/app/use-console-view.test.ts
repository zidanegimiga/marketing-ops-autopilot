import { describe, expect, it } from "vitest";
import { readConsoleView, writeConsoleView } from "./use-console-view.ts";

describe("console view in the URL", () => {
  it("reads the selected run and a known status", () => {
    expect(readConsoleView("?status=dead_lettered&run=run-7")).toEqual({
      run: "run-7",
      status: "dead_lettered",
    });
  });

  it("ignores a status it does not know", () => {
    expect(readConsoleView("?status=paused")).toEqual({ run: null, status: null });
  });

  it("writes only what is set", () => {
    expect(writeConsoleView({ run: "run-7", status: null })).toBe("?run=run-7");
    expect(writeConsoleView({ run: null, status: null })).toBe("/");
  });
});
