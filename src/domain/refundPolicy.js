import { DomainError } from "./errors.js";

const DAY_MS = 24 * 60 * 60 * 1000;

// Date-only event values end at the end of that calendar day.
export function isEventExpired(startsAt, now = new Date()) {
  if (typeof startsAt !== "string") return false;
  let startTime;
  if (/^\d{4}-\d{2}-\d{2}$/.test(startsAt)) {
    startTime = Date.parse(startsAt + "T23:59:59.999Z");
  } else {
    startTime = Date.parse(startsAt);
  }
  const currentTime = now instanceof Date ? now.getTime() : new Date(now).getTime();
  return Number.isFinite(startTime) && Number.isFinite(currentTime) && startTime < currentTime;
}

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
