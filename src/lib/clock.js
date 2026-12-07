// Return a small clock object so production and tests use the same time interface.
export function createClock(now = () => new Date()) {
  if (typeof now !== "function") throw new TypeError("Clock time source must be a function.");
  return Object.freeze({ now: () => new Date(now()) });
}

// Use the real system clock for normal application work.
export const systemClock = createClock();
