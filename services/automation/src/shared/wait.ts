export type Wait = (milliseconds: number) => Promise<void>;

export function createTimerWait(): Wait {
  return (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));
}
