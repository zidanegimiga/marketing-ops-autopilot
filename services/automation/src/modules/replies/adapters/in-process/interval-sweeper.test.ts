import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createIntervalSweeper } from "./interval-sweeper.ts";

describe("interval sweeper", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("sweeps on every interval once started, and not after it stops", async () => {
    const sweep = vi.fn(async () => 0);
    const sweeper = createIntervalSweeper(sweep, { intervalMilliseconds: 1000, onError: vi.fn() });

    await vi.advanceTimersByTimeAsync(1500);
    expect(sweep).not.toHaveBeenCalled();

    sweeper.start();
    await vi.advanceTimersByTimeAsync(2500);
    expect(sweep).toHaveBeenCalledTimes(2);

    await sweeper.stop();
    await vi.advanceTimersByTimeAsync(5000);
    expect(sweep).toHaveBeenCalledTimes(2);
  });

  it("skips a tick while a sweep is still running, and stop waits for it", async () => {
    let finish = () => {};
    const sweep = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const sweeper = createIntervalSweeper(sweep, { intervalMilliseconds: 1000, onError: vi.fn() });
    sweeper.start();

    await vi.advanceTimersByTimeAsync(3500);
    expect(sweep).toHaveBeenCalledTimes(1);

    let stopped = false;
    const stopping = sweeper.stop().then(() => {
      stopped = true;
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(stopped).toBe(false);

    finish();
    await stopping;
    expect(stopped).toBe(true);
  });

  it("reports a failed sweep and keeps going", async () => {
    const onError = vi.fn();
    const failure = new Error("database is down");
    const sweep = vi.fn().mockRejectedValueOnce(failure).mockResolvedValue(0);
    const sweeper = createIntervalSweeper(sweep, { intervalMilliseconds: 1000, onError });
    sweeper.start();

    await vi.advanceTimersByTimeAsync(2000);

    expect(onError).toHaveBeenCalledWith(failure);
    expect(sweep).toHaveBeenCalledTimes(2);
    await sweeper.stop();
  });
});
