import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { sendLead, setDraftsFail, signIn } from "./support.ts";

// WCAG 2.2 at levels A and AA.
const standard = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

// Each rule axe finds broken, with the elements that break it, so a failure
// says what to fix without opening the report.
async function problems(page: Page): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page }).withTags(standard).analyze();
  return violations.map(
    (violation) =>
      `${violation.id}: ${violation.help}\n${violation.nodes
        .map((node) => `  ${node.target.join(" ")}: ${node.failureSummary ?? ""}`)
        .join("\n")}`,
  );
}

test("the sign-in form meets WCAG 2.2 AA", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByLabel("Console token")).toBeVisible();
  expect(await problems(page)).toEqual([]);

  await page.getByLabel("Console token").fill("not-the-console-token");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  expect(await problems(page)).toEqual([]);
});

test("the console with a failed run open meets WCAG 2.2 AA", async ({ page }) => {
  await setDraftsFail(true);
  const runId = await sendLead();

  await signIn(page, `/?run=${runId}`);
  const run = page.getByRole("complementary", { name: "Run" });
  await expect(run.getByRole("button", { name: "Resend" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Runs" }).getByRole("table")).toBeVisible();
  expect(await problems(page)).toEqual([]);

  // Leave the model working for whatever runs next.
  await setDraftsFail(false);
});
