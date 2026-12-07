import { systemClock } from "../lib/clock.js";
import { offerFreedSeatToWaitlist } from "../services/waitlistService.js";

export const BOOKING_HOLD_MS = 10 * 60 * 1000;

// Expire old unpaid bookings and waitlist offers, then offer every newly free seat.
export async function runMaintenance(repository, clock = systemClock) {
  const now = clock.now();
  const cutoff = new Date(now.getTime() - BOOKING_HOLD_MS).toISOString();
  const expiredBookings = await repository.expirePendingBookings(cutoff, now.toISOString());
  const releasedOfferTiers = await repository.expireWaitlistOffers(now.toISOString());
  const tierIds = new Set([
    ...expiredBookings.map((item) => item.tierId),
    ...releasedOfferTiers,
  ]);
  const newOffers = [];
  for (const tierId of tierIds) {
    const offer = await offerFreedSeatToWaitlist(repository, tierId, clock);
    newOffers.push(...offer);
  }
  return { expiredBookings: expiredBookings.length, expiredOffers: releasedOfferTiers.length, newOffers };
}
