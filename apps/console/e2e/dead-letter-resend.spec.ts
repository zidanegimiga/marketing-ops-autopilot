import { expect, test } from "@playwright/test";
import { model } from "./settings.ts";
import { modelCalls, sendLead, setDraftsFail, signIn } from "./support.ts";

const stepsBeforeTheFailure = ["read-enquiry", "enrich", "score", "route"];
const stepsAfterTheDraft = [
  "record-reply",
  "create-contact",
  "create-deal",
  "notify-rep",
  "remember-alert",
];

test("a lead that failed to draft is found, fixed and resent without repeating its steps", async ({
  page,
}) => {
  await test.step("a lead arrives while the reply model is missing", async () => {
    await setDraftsFail(true);
    await sendLead();
  });

  await test.step("the week shows it waiting in dead letters", async () => {
    await signIn(page);
    const week = page.getByRole("region", { name: "This week" });
    await week.getByRole("button", { name: "Show them" }).click();
    await expect(page.getByRole("button", { name: "Dead letters" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page).toHaveURL(/status=dead_lettered/);
  });

  const run = page.getByRole("complementary", { name: "Run" });

  await test.step("the run says which step failed and why", async () => {
    const deadLetters = page.getByRole("region", { name: "Runs" });
    await deadLetters.getByRole("button", { name: "Lead follow-up" }).first().click();

    await expect(run.getByRole("region", { name: "Failure" })).toContainText(
      `Failed at draft-reply: Model ${model} is not available in Ollama. Pull it with: ollama pull ${model}`,
    );
    const steps = run.getByRole("region", { name: "Steps" }).getByRole("listitem");
    await expect(steps).toHaveCount(stepsBeforeTheFailure.length + 1);
    for (const [index, name] of stepsBeforeTheFailure.entries()) {
      await expect(steps.nth(index)).toContainText(`${name}Succeeded`);
    }
    await expect(steps.last()).toContainText("draft-replyFailed");
    // The model read the enquiry once; the refused drafts were never answered.
    expect(await modelCalls()).toEqual({ enquiry: 1, draft: 0 });
  });

  await test.step("after the fix, a resend finishes the run", async () => {
    await setDraftsFail(false);
    await run.getByRole("button", { name: "Resend" }).click();

    await expect(run.locator("header")).toContainText("Succeeded");
    await expect(run.getByRole("region", { name: "Failure" })).toHaveCount(0);
    await expect(run.locator("dt:text-is('Time saved') + dd")).toHaveText("25 min");
  });

  await test.step("nothing that had already succeeded ran again", async () => {
    // The enquiry was read on the first attempt only; the reply was drafted once.
    expect(await modelCalls()).toEqual({ enquiry: 0, draft: 1 });

    const names = await run
      .getByRole("region", { name: "Steps" })
      .getByRole("listitem")
      .evaluateAll((items) => items.map((item) => item.querySelector("span")?.textContent));
    expect(names).toEqual([...stepsBeforeTheFailure, "draft-reply", ...stepsAfterTheDraft]);
    expect(new Set(names).size).toBe(names.length);
  });

  await test.step("the selected run survives a reload", async () => {
    await page.reload();
    await expect(run.locator("header")).toContainText("Succeeded");
  });
});

test("a wrong token is refused and the token can be entered again", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Console token").fill("not-the-console-token");
  await page.getByRole("button", { name: "Sign in" }).click();

  await expect(page.getByRole("alert")).toHaveText(
    "That token was refused. Check it matches the service.",
  );
  await expect(page.getByLabel("Console token")).toHaveValue("");
});
