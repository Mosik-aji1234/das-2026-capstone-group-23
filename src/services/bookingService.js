import { DomainError } from "../domain/errors.js";
import {
  bookTickets as bookDomainTickets,
} from "../domain/inventory.js";
import { assertTransition } from "../domain/bookingStateMachine.js";
import { calculateRefund } from "../domain/refundPolicy.js";
import { systemClock } from "../lib/clock.js";
import { signTicketToken } from "../lib/ticketToken.js";
import { isEventExpired } from "../domain/refundPolicy.js";
import { offerFreedSeatToWaitlist } from "./waitlistService.js";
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
export async function createBooking(repository, userId, details, clock = systemClock) {
  const attendeeId = requireUserId(userId);
  if (!details || typeof details !== "object" || Array.isArray(details)) {
    throw new DomainError("VALIDATION", "Booking details are required.");
  }

  const store = await loadDomainStore(repository);
  const event = await repository.getEvent(details.eventId);
  if (event?.status === "published" && isEventExpired(event.date, clock.now())) {
    throw new DomainError("EVENT_EXPIRED", "This event has already ended.");
  }
  const booking = bookDomainTickets(store, {
    eventId: details.eventId,
    tierId: details.tierId,
    attendeeName: details.attendeeName ?? attendeeId,
    quantity: details.quantity,
    now: clock.now(),
  });
  booking.userId = attendeeId;
  booking.createdAt = clock.now().toISOString();
  if (typeof repository.ensureUser === "function") await repository.ensureUser(attendeeId);
  if (typeof repository.reserveBooking === "function") {
    return repository.reserveBooking(booking);
  }
  await repository.saveTier(store.tiers.get(booking.tierId));
  return repository.saveBooking(booking);
}

// Pay only for the caller's pending booking and never send card details to the mock gateway.
export async function payBooking(repository, paymentGateway, userId, reference, options = {}, clock = systemClock) {
  const attendeeId = requireUserId(userId);
  if (!options || typeof options !== "object" || Array.isArray(options)) {
    throw new DomainError("VALIDATION", "Payment options must be an object.");
  }
  if (options.decline !== undefined && typeof options.decline !== "boolean") {
    throw new DomainError("VALIDATION", "The mock decline option must be true or false.");
  }

  const booking = await requireOwnedBooking(repository, attendeeId, reference);
  if (booking.expiredAt) {
    throw new DomainError("BOOKING_EXPIRED", "This unpaid booking has expired.");
  }
  const event = await repository.getEvent(booking.eventId);
  if (isEventExpired(event.date, clock.now())) {
    throw new DomainError("EVENT_EXPIRED", "This event has already ended.");
  }
  assertTransition(booking.status, "paid");
  if ((booking.paymentAttempts ?? 0) >= 3) {
    throw new DomainError("PAYMENT_ATTEMPTS_EXHAUSTED", "You have used all three payment attempts for this booking.");
  }

  const payment = await paymentGateway.charge({ decline: options.decline === true });
  booking.paymentAttempts = (booking.paymentAttempts ?? 0) + 1;
  if (payment.status === "declined") {
    await repository.saveBooking(booking);
    throw new DomainError("PAYMENT_DECLINED", "The mock payment was declined. Try again.");
  }
  if (payment.status !== "succeeded") {
    await repository.saveBooking(booking);
    throw new DomainError("PAYMENT_FAILED", "The mock payment could not be completed.");
  }

  booking.status = "paid";
  booking.paidAt = clock.now().toISOString();
  booking.paymentTransactionId = payment.transactionId;
  await repository.saveBooking(booking);
  return { booking, payment: { status: payment.status } };
}

// Calculate a paid booking's refund without changing its status or inventory.
export async function previewBookingRefund(repository, userId, reference, clock = systemClock) {
  const attendeeId = requireUserId(userId);
  const booking = await requireOwnedBooking(repository, attendeeId, reference);
  if (booking.status !== "paid") return { refundKobo: 0, status: booking.status };
  const event = await repository.getEvent(booking.eventId);
  if (isEventExpired(event.date, clock.now())) {
    return { refundKobo: 0, status: "no_show" };
  }
  return {
    refundKobo: calculateRefund({ amountKobo: booking.totalKobo, startsAt: event.date, now: clock.now() }),
    status: booking.status,
  };
}

// Cancel a pending or paid booking once; paid cancellations use the refund policy.
export async function cancelBooking(repository, paymentGateway, userId, reference, clock = systemClock) {
  const attendeeId = requireUserId(userId);
  const booking = await requireOwnedBooking(repository, attendeeId, reference);
  if (booking.status === "pending") {
    assertTransition(booking.status, "cancelled");
    const result = await repository.cancelBookingAndRelease(booking.id, {
      expectedStatus: "pending", status: "cancelled",
    });
    await offerFreedSeatToWaitlist(repository, result.tierId, clock);
    return result.booking;
  }
  if (booking.status !== "paid") {
    throw new DomainError("CONFLICT", "This booking has already been cancelled or refunded.");
  }
  const event = await repository.getEvent(booking.eventId);
  if (isEventExpired(event.date, clock.now())) {
    throw new DomainError("EVENT_EXPIRED", "This event has already ended.");
  }
  assertTransition(booking.status, "refunded");
  const refundKobo = calculateRefund({
    amountKobo: booking.totalKobo,
    startsAt: event.date,
    now: clock.now(),
  });
  const result = await repository.cancelBookingAndRelease(booking.id, {
    expectedStatus: "paid", status: "refunded", refundKobo,
  });
  const refund = await paymentGateway.refund({
    transactionId: booking.paymentTransactionId,
    amountKobo: refundKobo,
  });
  await offerFreedSeatToWaitlist(repository, result.tierId, clock);
  return { ...result.booking, refundKobo, refundStatus: refund.status };
}

// Return booking summaries for one attendee, with event and ticket labels.
export async function listBookingsForUser(repository, userId, ticketSecret, clock = systemClock) {
  const bookings = await repository.listBookings();
  const events = new Map((await repository.listEvents()).map((event) => [event.id, event]));
  const tiers = new Map((await repository.listTiers()).map((tier) => [tier.id, tier]));
  return bookings.filter((booking) => booking.userId === userId).map((booking) => ({
    ...booking,
    eventTitle: events.get(booking.eventId)?.title ?? "Event no longer available",
    eventDate: events.get(booking.eventId)?.date ?? null,
    eventExpired: events.has(booking.eventId)
      ? isEventExpired(events.get(booking.eventId).date, clock.now())
      : false,
    tierName: tiers.get(booking.tierId)?.name ?? "Ticket",
    ...(booking.status === "paid"
      ? { ticketCode: signTicketToken(booking.reference, ticketSecret, clock.now().getTime()) }
      : {}),
  }));
}

// Find a booking only when the requesting attendee owns it.
export async function getBookingForUser(repository, userId, reference) {
  return requireOwnedBooking(repository, userId, reference);
}
