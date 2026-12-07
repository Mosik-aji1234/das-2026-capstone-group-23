import { DomainError } from "../domain/errors.js";
import { assertTransition } from "../domain/bookingStateMachine.js";
import { systemClock } from "../lib/clock.js";
import { verifyTicketToken } from "../lib/ticketToken.js";

// Verify a ticket and atomically admit the first staff scan for the chosen event.
export async function checkInTicket(repository, code, eventId, ticketSecret, clock = systemClock) {
  if (typeof eventId !== "string" || eventId.trim() === "") {
    throw new DomainError("VALIDATION", "Choose the event for this check-in.");
  }

  let claims;
  try {
    claims = verifyTicketToken(code, ticketSecret);
  } catch (error) {
    if (error instanceof DomainError && error.code === "CONFIGURATION") throw error;
    throw new DomainError("INVALID", "Ticket code is invalid.");
  }

  const booking = await repository.getBookingByReference(claims.reference);
  if (!booking) throw new DomainError("INVALID", "Ticket code is invalid.");
  if (booking.eventId !== eventId) {
    throw new DomainError("WRONG_EVENT", "This ticket is for a different event.");
  }
  if (booking.status === "checked_in" && booking.checkedInAt) {
    return { status: "duplicate", checkedInAt: booking.checkedInAt };
  }
  if (booking.status !== "paid") {
    throw new DomainError("INVALID", "This ticket is not valid for check-in.");
  }

  assertTransition(booking.status, "checked_in");
  const checkedInAt = clock.now().toISOString();
  const changed = await repository.checkInBooking(claims.reference, eventId, checkedInAt);
  if (changed === 1) return { status: "checked_in", reference: claims.reference, checkedInAt };

  // A competing staff scan may have won the atomic update after our first read.
  const latest = await repository.getBookingByReference(claims.reference);
  if (latest?.status === "checked_in" && latest.checkedInAt) {
    return { status: "duplicate", checkedInAt: latest.checkedInAt };
  }
  throw new DomainError("INVALID", "This ticket is not valid for check-in.");
}
