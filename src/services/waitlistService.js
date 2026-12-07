import { DomainError } from "../domain/errors.js";
import { newId, newReference } from "../domain/ids.js";
import { systemClock } from "../lib/clock.js";
import { offerReleasedSeats } from "./seatService.js";

const OFFER_DURATION_MS = 5 * 60 * 1000;

// Add one attendee to a sold-out ticket tier and preserve FIFO join order.
export async function joinWaitlist(repository, user, details, clock = systemClock) {
  if (!details || typeof details !== "object" || Array.isArray(details)
    || typeof details.eventId !== "string" || typeof details.tierId !== "string") {
    throw new DomainError("VALIDATION", "An event and ticket tier are required.");
  }
  const event = await repository.getEvent(details.eventId);
  const tier = await repository.getTier(details.tierId);
  if (!event || !tier || tier.eventId !== event.id || event.status !== "published") {
    throw new DomainError("NOT_FOUND", "Published event ticket tier was not found.");
  }
  const entry = {
    id: newId(), eventId: event.id, tierId: tier.id, userId: user.id,
    quantity: 1, status: "waiting", createdAt: clock.now().toISOString(),
  };
  return repository.joinWaitlistEntry(entry);
}

// Accept a live offer and convert its reserved seat into an ordinary pending booking.
export async function acceptWaitlistOffer(repository, user, offerId, clock = systemClock) {
  const offer = await repository.getWaitlistEntry(offerId, user.id);
  if (!offer) throw new DomainError("NOT_FOUND", "Waitlist offer was not found.");
  const tier = await repository.getTier(offer.tierId);
  if (!tier) throw new DomainError("NOT_FOUND", "Ticket tier was not found.");
  const now = clock.now();
  const booking = {
    id: newId(), reference: newReference(), eventId: offer.eventId,
    tierId: offer.tierId, userId: user.id, attendeeName: user.email ?? user.id,
    quantity: 1, totalKobo: tier.priceKobo, status: "pending", createdAt: now.toISOString(),
  };
  const result = await repository.acceptWaitlistOffer(offerId, user.id, now.toISOString(), booking);
  return result.booking;
}

// Immediately offer seats freed by a cancellation to the next attendee in line.
export async function offerFreedSeatToWaitlist(repository, tierId, clock = systemClock) {
  return offerReleasedSeats(repository, tierId, clock, OFFER_DURATION_MS);
}
