import { DomainError } from "../domain/errors.js";
import {
  bookTickets as bookDomainTickets,
  cancelBooking as cancelDomainBooking,
  findBookingByReference,
} from "../domain/inventory.js";
import { assertTransition } from "../domain/bookingStateMachine.js";
import { loadDomainStore } from "./domainStore.js";

// Require the temporary caller identity used until login arrives in Build 7.
function requireUserId(userId) {
  if (typeof userId !== "string" || userId.trim() === "") {
    throw new DomainError("UNAUTHENTICATED", "A signed-in account is required.");
  }
  return userId.trim();
}

// Find a booking and stop other callers from viewing or changing it.
async function requireOwnedBooking(repository, userId, reference) {
  const booking = await repository.getBookingByReference(reference);
  if (!booking) throw new DomainError("NOT_FOUND", "Booking " + reference + " was not found.");
  if (booking.userId !== userId) {
    throw new DomainError("NOT_FOUND", "Booking " + reference + " was not found.");
  }
  return booking;
}

// Create a pending booking for the caller and save its updated ticket inventory.
export async function createBooking(repository, userId, details) {
  const attendeeId = requireUserId(userId);
  if (!details || typeof details !== "object" || Array.isArray(details)) {
    throw new DomainError("VALIDATION", "Booking details are required.");
  }

  const store = await loadDomainStore(repository);
  const booking = bookDomainTickets(store, {
    eventId: details.eventId,
    tierId: details.tierId,
    attendeeName: details.attendeeName ?? attendeeId,
    quantity: details.quantity,
  });
  booking.userId = attendeeId;
  if (typeof repository.ensureUser === "function") await repository.ensureUser(attendeeId);
  if (typeof repository.reserveBooking === "function") {
    return repository.reserveBooking(booking);
  }
  await repository.saveTier(store.tiers.get(booking.tierId));
  return repository.saveBooking(booking);
}

// Pay only for the caller's pending booking and never send card details to the mock gateway.
export async function payBooking(repository, paymentGateway, userId, reference, options = {}) {
  const attendeeId = requireUserId(userId);
  if (!options || typeof options !== "object" || Array.isArray(options)) {
    throw new DomainError("VALIDATION", "Payment options must be an object.");
  }
  if (options.decline !== undefined && typeof options.decline !== "boolean") {
    throw new DomainError("VALIDATION", "The mock decline option must be true or false.");
  }

  const booking = await requireOwnedBooking(repository, attendeeId, reference);
  assertTransition(booking.status, "paid");

  const payment = await paymentGateway.charge({ decline: options.decline === true });
  if (payment.status === "declined") {
    throw new DomainError("PAYMENT_DECLINED", "The mock payment was declined. Try again.");
  }
  if (payment.status !== "succeeded") {
    throw new DomainError("PAYMENT_FAILED", "The mock payment could not be completed.");
  }

  booking.status = "paid";
  booking.paymentTransactionId = payment.transactionId;
  await repository.saveBooking(booking);
  return { booking, payment: { status: payment.status } };
}

// Cancel an unpaid booking, release its seats, and refuse paid-booking cancellation in this build.
export async function cancelBooking(repository, userId, reference) {
  const attendeeId = requireUserId(userId);
  const booking = await requireOwnedBooking(repository, attendeeId, reference);
  assertTransition(booking.status, "cancelled");
  if (booking.status !== "pending") {
    throw new DomainError("INVALID_TRANSITION", "Only unpaid bookings can be cancelled in Build 4.");
  }

  const store = await loadDomainStore(repository);
  const cancelled = cancelDomainBooking(store, booking.id);
  if (typeof repository.cancelReservedBooking === "function") {
    return repository.cancelReservedBooking(cancelled);
  }
  await repository.saveTier(store.tiers.get(cancelled.tierId));
  return repository.saveBooking(cancelled);
}

// Return booking summaries for one attendee, with event and ticket labels.
export async function listBookingsForUser(repository, userId) {
  const bookings = await repository.listBookings();
  const events = new Map((await repository.listEvents()).map((event) => [event.id, event]));
  const tiers = new Map((await repository.listTiers()).map((tier) => [tier.id, tier]));
  return bookings.filter((booking) => booking.userId === userId).map((booking) => ({
    ...booking,
    eventTitle: events.get(booking.eventId)?.title ?? "Event no longer available",
    tierName: tiers.get(booking.tierId)?.name ?? "Ticket",
  }));
}

// Find a booking only when the requesting attendee owns it.
export async function getBookingForUser(repository, userId, reference) {
  return requireOwnedBooking(repository, userId, reference);
}
