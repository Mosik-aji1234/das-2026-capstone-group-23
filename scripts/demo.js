import {
  addTier,
  bookTickets,
  cancelBooking,
  createEvent,
  createStore,
  findBookingByReference,
  getNextWaitlistEntry,
  joinWaitlist,
  publishEvent,
} from "../src/domain/inventory.js";
import { DomainError } from "../src/domain/errors.js";

// Show the Build 1 booking flow from event setup through the waitlist.
function main() {
  const store = createStore();
  const event = createEvent(store, {
    title: "Lagos Tech Meetup",
    city: "Lagos",
    venue: "Civic Centre",
    date: "2027-03-20",
  });
  const tier = addTier(store, event.id, { name: "General", priceKobo: 500000, capacity: 3 });
  publishEvent(store, event.id);

  console.log(`${event.title} — ${tier.capacity} ${tier.name} seats`);
  const ada = bookTickets(store, {
    eventId: event.id, tierId: tier.id, attendeeName: "Ada", quantity: 2,
  });
  console.log(`Ada booked ${ada.quantity}; ${tier.capacity - tier.sold} seat left.`);

  bookTickets(store, { eventId: event.id, tierId: tier.id, attendeeName: "Bayo", quantity: 1 });
  console.log("Bayo booked the final seat.");

  try {
    bookTickets(store, { eventId: event.id, tierId: tier.id, attendeeName: "Chika", quantity: 1 });
  } catch (error) {
    if (!(error instanceof DomainError)) throw error;
    console.log(`Chika's booking was refused: ${error.code} — ${error.message}`);
  }

  joinWaitlist(store, { eventId: event.id, tierId: tier.id, attendeeName: "Chika" });
  joinWaitlist(store, { eventId: event.id, tierId: tier.id, attendeeName: "Dara" });
  console.log("Chika and Dara joined the waitlist.");

  const found = findBookingByReference(store, ada.reference);
  console.log(`Lookup ${found.reference}: ${found.attendeeName}'s booking for ${found.quantity} tickets.`);

  cancelBooking(store, ada.id);
  const next = getNextWaitlistEntry(store, tier.id);
  console.log(`Ada cancelled; ${tier.capacity - tier.sold} seats are free. Next in line: ${next.attendeeName}.`);
}

main();
