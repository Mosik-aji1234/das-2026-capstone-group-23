import { DomainError } from "./errors.js";

const DAY_MS = 24 * 60 * 60 * 1000;

// Calculate a whole-kobo refund using the time remaining before the event.
export function calculateRefund({ amountKobo, startsAt, now }) {
  if (!Number.isSafeInteger(amountKobo) || amountKobo < 0) {
    throw new DomainError("VALIDATION", "Refund amount must be a whole number of kobo.");
  }
  const startTime = new Date(startsAt).getTime();
  const currentTime = new Date(now).getTime();
  if (!Number.isFinite(startTime) || !Number.isFinite(currentTime)) {
    throw new DomainError("VALIDATION", "Event start and current time must be valid dates.");
  }
  if (startTime <= currentTime) {
    throw new DomainError("EVENT_STARTED", "This event has already started.");
  }

  const timeRemaining = startTime - currentTime;
  const percentage = timeRemaining >= 7 * DAY_MS ? 100 : timeRemaining >= 2 * DAY_MS ? 50 : 0;
  return Math.floor((amountKobo * percentage) / 100);
}
