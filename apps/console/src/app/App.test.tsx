import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { UnauthorizedError } from "../api/console-api.ts";
import { createFakeConsoleApi, sampleRun } from "../testing/fake-console-api.ts";
import { App } from "./App.tsx";
import { createMemoryTokenStorage } from "./token-storage.ts";

afterEach(() => {
  window.history.replaceState(null, "", "/");
});

describe("App", () => {
  it("asks for the token, keeps it and shows the console", async () => {
    const fake = createFakeConsoleApi([sampleRun()]);
    const storage = createMemoryTokenStorage();
    const tokens: string[] = [];
    render(
      <App
        tokenStorage={storage}
        createApi={(token) => {
          tokens.push(token);
          return fake.api;
        }}
      />,
    );

    await userEvent.type(screen.getByLabelText("Console token"), "  console-token  ");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("button", { name: "Lead follow-up" })).toBeTruthy();
    expect(storage.read()).toBe("console-token");
    expect(tokens).toContain("console-token");
  });

  it("goes straight to the console with a stored token", async () => {
    const fake = createFakeConsoleApi([sampleRun()]);
    render(<App tokenStorage={createMemoryTokenStorage("stored")} createApi={() => fake.api} />);

    expect(await screen.findByText("Time saved this week")).toBeTruthy();
  });

  it("forgets a refused token and says so", async () => {
    const fake = createFakeConsoleApi([sampleRun()]);
    fake.failEveryReadWith(new UnauthorizedError());
    const storage = createMemoryTokenStorage("old-token");
    render(<App tokenStorage={storage} createApi={() => fake.api} />);

    expect((await screen.findByRole("alert")).textContent).toContain("That token was refused");
    expect(storage.read()).toBeNull();
  });

  it("signs out and forgets the token", async () => {
    const fake = createFakeConsoleApi([sampleRun()]);
    const storage = createMemoryTokenStorage("stored");
    render(<App tokenStorage={storage} createApi={() => fake.api} />);

    await userEvent.click(await screen.findByRole("button", { name: "Sign out" }));

    expect(screen.getByLabelText("Console token")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(storage.read()).toBeNull();
  });
});
