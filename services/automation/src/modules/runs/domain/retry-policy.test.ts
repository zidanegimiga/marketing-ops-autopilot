import { describe, expect, it } from "vitest";
import { backoffDelay, type RetryPolicy, shouldRetry } from "./retry-policy.ts";
import { permanentFailure, transientFailure } from "./step-failure.ts";

const policy: RetryPolicy = {
  maxAttempts: 3,
  baseDelayMilliseconds: 100,
  maxDelayMilliseconds: 350,
};

describe("shouldRetry", () => {
  it("retries a transient failure while attempts remain", () => {
    expect(shouldRetry(transientFailure("timeout"), 1, policy)).toBe(true);
    expect(shouldRetry(transientFailure("timeout"), 2, policy)).toBe(true);
  });

  it("stops after the last attempt", () => {
    expect(shouldRetry(transientFailure("timeout"), 3, policy)).toBe(false);
  });

  it("never retries a permanent failure", () => {
    expect(shouldRetry(permanentFailure("field missing"), 1, policy)).toBe(false);
  });
});

describe("backoffDelay", () => {
  it("doubles the ceiling after each attempt", () => {
    expect(backoffDelay(1, policy, 1)).toBe(100);
    expect(backoffDelay(2, policy, 1)).toBe(200);
  });

  it("caps the ceiling at the maximum delay", () => {
    expect(backoffDelay(3, policy, 1)).toBe(350);
    expect(backoffDelay(10, policy, 1)).toBe(350);
  });

  it("picks a point below the ceiling from the random fraction", () => {
    expect(backoffDelay(2, policy, 0.25)).toBe(50);
    expect(backoffDelay(2, policy, 0)).toBe(0);
  });
});
