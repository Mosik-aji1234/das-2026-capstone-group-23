import { DomainError } from "./errors.js";

// Keep the booking statuses together so the rest of the app uses the same names.
export const BOOKING_STATES = Object.freeze([
  "pending",
  "paid",
  "cancelled",
  "refunded",
  "checked_in",
]);

// List every allowed move; states absent from this list are final.
export const BOOKING_TRANSITIONS = Object.freeze({
  pending: Object.freeze(["paid", "cancelled"]),
  paid: Object.freeze(["checked_in", "refunded", "cancelled"]),
  cancelled: Object.freeze([]),
  refunded: Object.freeze([]),
  checked_in: Object.freeze([]),
});

// Say whether a booking can move from one known state to another.
export function canTransition(from, to) {
  if (!Object.hasOwn(BOOKING_TRANSITIONS, from)) return false;
  return BOOKING_TRANSITIONS[from].includes(to);
}

// Reject an illegal state change with a stable code for callers and tests.
export function assertTransition(from, to) {
  if (!canTransition(from, to)) {
    throw new DomainError(
      "INVALID_TRANSITION",
      "A booking cannot move from \"" + from + "\" to \"" + to + "\".",
    );
  }
  return true;
}
