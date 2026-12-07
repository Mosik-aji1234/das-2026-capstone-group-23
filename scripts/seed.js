import { SqliteRepository } from "../src/repositories/sqlite.js";

// Keep the public demo list recognizable after the app switches from mock data to SQLite.
const sampleEvents = [
  {
    id: "event-lagos-design",
    title: "Lagos Design Week",
    city: "Lagos",
    venue: "Landmark Centre",
    date: "2027-02-16T10:00:00.000Z",
    tiers: [
      { id: "tier-design-general", name: "General admission", priceKobo: 500000, capacity: 120, sold: 44 },
      { id: "tier-design-vip", name: "Studio pass", priceKobo: 2500000, capacity: 40, sold: 40 },
    ],
  },
  {
    id: "event-abuja-jazz",
    title: "Abuja Jazz Night",
    city: "Abuja",
    venue: "Arts Pavilion",
    date: "2027-01-22T18:00:00.000Z",
    tiers: [
      { id: "tier-jazz-early", name: "Early bird", priceKobo: 180000, capacity: 30, sold: 30 },
      { id: "tier-jazz-general", name: "General admission", priceKobo: 250000, capacity: 80, sold: 51 },
    ],
  },
  {
    id: "event-ibadan-food",
    title: "Ibadan Food & Culture Fair",
    city: "Ibadan",
    venue: "Cocoa House Gardens",
    date: "2027-03-05T11:00:00.000Z",
    tiers: [
      { id: "tier-food-general", name: "Day pass", priceKobo: 100000, capacity: 200, sold: 38 },
      { id: "tier-food-family", name: "Family pass", priceKobo: 350000, capacity: 60, sold: 14 },
    ],
  },
  {
    id: "event-lagos-creators",
    title: "Lagos Creators Meetup",
    city: "Lagos",
    venue: "The Workshop, Yaba",
    date: "2027-01-09T09:00:00.000Z",
    tiers: [
      { id: "tier-creators-general", name: "Community pass", priceKobo: 0, capacity: 45, sold: 45 },
    ],
  },
];

// Add each missing sample event once, leaving organizer-created records untouched.
async function addMissingEvents(repository) {
  await repository.ensureUser("seed-organizer");
  for (const sample of sampleEvents) {
    if (await repository.getEvent(sample.id)) {
      console.log("Already seeded:", sample.title);
      continue;
    }

    const event = {
      ...sample,
      organizerId: "seed-organizer",
      status: "draft",
      tierIds: sample.tiers.map((tier) => tier.id),
    };
    delete event.tiers;
    await repository.saveEvent(event);
    for (const tier of sample.tiers) {
      await repository.saveTier({ ...tier, eventId: sample.id });
    }
    event.status = "published";
    await repository.saveEvent(event);
    console.log("Added sample event:", sample.title);
  }
}

const repository = new SqliteRepository();
try {
  // Retain the original single Lagos starter event when upgrading an existing database.
  if (!(await repository.getEvent("seed-event-1"))) {
    await repository.ensureUser("seed-organizer");
    await repository.ensureUser("seed-attendee");
    await repository.saveEvent({
      id: "seed-event-1", organizerId: "seed-organizer", title: "Lagos Community Tech Night",
      city: "Lagos", venue: "Civic Centre", date: "2099-06-01", status: "draft",
      tierIds: ["seed-tier-1"],
    });
    await repository.saveTier({
      id: "seed-tier-1", eventId: "seed-event-1", name: "General",
      priceKobo: 500000, capacity: 50, sold: 0,
    });
    await repository.saveEvent({
      id: "seed-event-1", organizerId: "seed-organizer", title: "Lagos Community Tech Night",
      city: "Lagos", venue: "Civic Centre", date: "2099-06-01", status: "published",
      tierIds: ["seed-tier-1"],
    });
    console.log("Added sample event: Lagos Community Tech Night");
  }
  await addMissingEvents(repository);
} finally {
  repository.close();
}
