import { createStore } from "../domain/inventory.js";

// Rebuild the domain's Map indexes from repository records for one service operation.
export async function loadDomainStore(repository) {
  const snapshot = await repository.getSnapshot();
  const store = createStore();

  for (const event of snapshot.events) store.events.set(event.id, event);
  for (const tier of snapshot.tiers) store.tiers.set(tier.id, tier);
  for (const booking of snapshot.bookings) {
    store.bookingsById.set(booking.id, booking);
    store.bookingsByReference.set(booking.reference, booking);
  }
  return store;
}
