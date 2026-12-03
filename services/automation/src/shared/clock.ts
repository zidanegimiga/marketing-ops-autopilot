export interface Clock {
  now(): Date;
}

export function createSystemClock(): Clock {
  return { now: () => new Date() };
}

export function createFixedClock(fixedTime: Date): Clock {
  return { now: () => new Date(fixedTime) };
}
