import { SqliteRepository } from "../src/repositories/sqlite.js";

const repository = new SqliteRepository();

try {
  if (await repository.getEvent("seed-event-1")) {
    console.log("Sample data already exists; nothing was added.");
  } else {
    await repository.ensureUser("seed-organizer");
    await repository.ensureUser("seed-attendee");
    await repository.saveEvent({
      id: "seed-event-1",
      organizerId: "seed-organizer",
      title: "Lagos Community Tech Night",
      city: "Lagos",
      venue: "Civic Centre",
      date: "2099-06-01",
      status: "draft",
      tierIds: ["seed-tier-1"],
    });
    await repository.saveTier({
      id: "seed-tier-1",
      eventId: "seed-event-1",
      name: "General",
      priceKobo: 500000,
      capacity: 50,
      sold: 0,
    });
    await repository.saveEvent({
      id: "seed-event-1",
      organizerId: "seed-organizer",
      title: "Lagos Community Tech Night",
      city: "Lagos",
      venue: "Civic Centre",
      date: "2099-06-01",
      status: "published",
      tierIds: ["seed-tier-1"],
    });
    console.log("Added sample event seed-event-1 with 50 available tickets.");
  }
} finally {
  repository.close();
}
