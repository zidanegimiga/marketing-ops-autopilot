export interface IntervalSweeperOptions {
  readonly intervalMilliseconds: number;
  readonly onError: (error: unknown) => void;
}

export interface IntervalSweeper {
  start(): void;
  // Stops the timer and waits for a sweep in progress to finish.
  stop(): Promise<void>;
}

// Calls the sweep on a timer, never two at once. A failed sweep is reported
// and the next one runs on time.
export function createIntervalSweeper(
  sweep: () => Promise<unknown>,
  { intervalMilliseconds, onError }: IntervalSweeperOptions,
): IntervalSweeper {
  let timer: NodeJS.Timeout | undefined;
  let inProgress: Promise<void> | undefined;

  function tick() {
    if (inProgress !== undefined) {
      return;
    }
    inProgress = sweep()
      .then(
        () => undefined,
        (error: unknown) => onError(error),
      )
      .finally(() => {
        inProgress = undefined;
      });
  }

  return {
    start() {
      if (timer === undefined) {
        timer = setInterval(tick, intervalMilliseconds);
        // A pending sweep should not keep the process alive.
        timer.unref();
      }
    },
    async stop() {
      clearInterval(timer);
      timer = undefined;
      await inProgress;
    },
  };
}
