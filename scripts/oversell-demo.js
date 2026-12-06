import { MemoryRepository } from "../src/repositories/memory.js";
import { SqliteRepository } from "../src/repositories/sqlite.js";
import { createEvent, addTier, publishEvent } from "../src/services/eventService.js";
import { createBooking } from "../src/services/bookingService.js";

// Create a published one-seat event for the requested repository.
async function prepareLastSeat(repository, label) {
  const event = await createEvent(repository, label + "-organizer", {
    title: "One Last Ticket",
    city: "Lagos",
    venue: "Civic Centre",
    date: "2099-06-01",
  });
  const tier = await addTier(repository, label + "-organizer", event.id, {
    name: "Last seat",
    priceKobo: 50000,
    capacity: 1,
  });
  await publishEvent(repository, label + "-organizer", event.id);
  return { event, tier };
}

// Make fifty booking attempts together and summarize their final outcomes.
async function runRace(repository, event, tier, label) {
  const attempts = await Promise.all(Array.from({ length: 50 }, (_, index) =>
    createBooking(repository, label + "-attendee-" + index, {
      eventId: event.id,
      tierId: tier.id,
      attendeeName: "Attendee " + index,
      quantity: 1,
    }).then((booking) => ({ booking })).catch((error) => ({ error })),
  ));
  const successes = attempts.filter((attempt) => attempt.booking).length;
  const sold = (await repository.getTier(tier.id)).sold;
  return { successes, sold };
}

// Show the original memory race, then the SQLite conditional reservation fix.
const memory = new MemoryRepository();
const beforeSetup = await prepareLastSeat(memory, "before");
const before = await runRace(memory, beforeSetup.event, beforeSetup.tier, "before");
console.log(`Before fix (memory): ${before.successes} bookings succeeded; ${before.sold} seat(s) recorded sold.`);

const sqlite = new SqliteRepository(":memory:");
try {
  const afterSetup = await prepareLastSeat(sqlite, "after");
  const after = await runRace(sqlite, afterSetup.event, afterSetup.tier, "after");
  console.log(`After fix (SQLite): ${after.successes} booking(s) succeeded; ${after.sold} seat(s) recorded sold.`);
} finally {
  sqlite.close();
}
