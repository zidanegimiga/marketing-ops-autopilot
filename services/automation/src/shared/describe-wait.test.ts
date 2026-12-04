import { expect, it } from "vitest";
import { describeWait } from "./describe-wait.ts";

it.each([
  [0, "0 minutes"],
  [1, "1 minute"],
  [60, "1 hour"],
  [136, "2 hours 16 minutes"],
  [1440, "1 day"],
  [1620, "1 day 3 hours"],
])("describes a wait of %i minutes as %s", (minutes, text) => {
  expect(describeWait(minutes)).toBe(text);
});
