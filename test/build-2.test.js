import test from "node:test";
import assert from "node:assert/strict";
import { DomainError } from "../src/domain/errors.js";
import {
  addTier,
  bookTickets,
  cancelBooking,
  createEvent,
  createStore,
  listEventSummaries,
  publishEvent,
  unpublishEvent,
} from "../src/domain/inventory.js";
import { filterEvents, searchEvents, sortEvents } from "../src/domain/eventSearch.js";
import { mergeSort } from "../src/domain/sorting.js";

// Create a valid draft event for a focused test.
function makeDraft(store, details = {}) {
  return createEvent(store, {
    title: details.title ?? "Lagos Tech Meetup",
    city: details.city ?? "Lagos",
    venue: details.venue ?? "Civic Centre",
    date: details.date ?? "2026-12-05",
  });
}

// Create and publish an event with one tier unless a test needs a draft.
function makePublished(store, details = {}) {
  const event = makeDraft(store, details);
  const tier = addTier(store, event.id, {
    name: details.tierName ?? "General",
    priceKobo: details.priceKobo ?? 500000,
    capacity: details.capacity ?? 10,
  });
  publishEvent(store, event.id);
  return { event, tier };
}

// Assert that an operation fails with the requested domain error code.
function assertDomainCode(code, operation) {
  assert.throws(operation, (error) => error instanceof DomainError && error.code === code);
}

// Read public summaries from a store.
function publicSummaries(store) {
  return listEventSummaries(store);
}

test("S02: a new organizer event is a draft with an id and is hidden publicly", () => {
  const store = createStore();
  const event = makeDraft(store);

  assert.ok(event.id);
  assert.equal(event.status, "draft");
  assert.equal(publicSummaries(store).length, 0);
  assert.equal(listEventSummaries(store, { publishedOnly: false })[0].id, event.id);
});

test("S02: missing title or city and an impossible date fail without saving an event", () => {
  const store = createStore();
  const valid = { title: "Meetup", city: "Lagos", venue: "Hall", date: "2026-12-05" };

  for (const details of [
    { ...valid, title: " " },
    { ...valid, city: "" },
    { ...valid, date: "2026-02-30" },
  ]) {
    assertDomainCode("VALIDATION", () => createEvent(store, details));
  }
  assert.equal(store.events.size, 0);
});

test("S03: an organizer's tier stores a whole-kobo price and correct starting inventory", () => {
  const store = createStore();
  const event = makeDraft(store);
  const tier = addTier(store, event.id, { name: "General", priceKobo: 500000, capacity: 100 });
  const summary = listEventSummaries(store, { publishedOnly: false })[0];

  assert.equal(tier.sold, 0);
  assert.equal(summary.tiers[0].available, 100);
  assert.equal(summary.tiers[0].priceKobo, 500000);
});

test("S03: fractional prices and capacities below one fail without adding a tier", () => {
  const store = createStore();
  const event = makeDraft(store);

  assertDomainCode("VALIDATION", () => addTier(store, event.id, {
    name: "General", priceKobo: 500000.5, capacity: 100,
  }));
  assertDomainCode("VALIDATION", () => addTier(store, event.id, {
    name: "General", priceKobo: 500000, capacity: 0,
  }));
  assertDomainCode("VALIDATION", () => addTier(store, event.id, {
    name: "General", priceKobo: 500000, capacity: 1.5,
  }));
  assert.equal(store.tiers.size, 0);
  assert.deepEqual(event.tierIds, []);
});

test("S03: adding a tier for an unknown event returns NOT_FOUND", () => {
  const store = createStore();

  assertDomainCode("NOT_FOUND", () => addTier(store, "missing-event", {
    name: "General", priceKobo: 500000, capacity: 100,
  }));
  assert.equal(store.tiers.size, 0);
});

test("S04: publishing a draft with a tier makes it visible to attendees", () => {
  const store = createStore();
  const event = makeDraft(store);
  addTier(store, event.id, { name: "General", priceKobo: 500000, capacity: 10 });

  publishEvent(store, event.id);

  assert.equal(event.status, "published");
  assert.equal(publicSummaries(store)[0].id, event.id);
});

test("S04: an event without tiers cannot be published and stays a hidden draft", () => {
  const store = createStore();
  const event = makeDraft(store);

  assertDomainCode("INVALID_STATE", () => publishEvent(store, event.id));

  assert.equal(event.status, "draft");
  assert.equal(publicSummaries(store).length, 0);
});

test("S04: unpublishing an event hides it but retains it in the organizer's list", () => {
  const store = createStore();
  const { event } = makePublished(store);

  unpublishEvent(store, event.id);

  assert.equal(event.status, "draft");
  assert.equal(publicSummaries(store).length, 0);
  assert.equal(listEventSummaries(store, { publishedOnly: false })[0].id, event.id);
});

test("S05: attendee text search matches title or venue without case sensitivity", () => {
  const store = createStore();
  makePublished(store, { title: "Lagos Tech Meetup", venue: "Civic Centre" });
  makePublished(store, { title: "Abuja Jazz Night", city: "Abuja", venue: "Arts Hall" });
  makePublished(store, { title: "Evening Social", venue: "Jazz Pavilion" });

  assert.deepEqual(filterEvents(publicSummaries(store), { q: "JAZZ" })
    .map((event) => event.title), ["Abuja Jazz Night", "Evening Social"]);
});

test("S05: city filtering is exact apart from letter case", () => {
  const store = createStore();
  makePublished(store, { title: "Lagos A", city: "Lagos" });
  makePublished(store, { title: "Lagos B", city: "LAGOS" });
  makePublished(store, { title: "Abuja", city: "Abuja" });

  assert.deepEqual(filterEvents(publicSummaries(store), { city: "lagos" })
    .map((event) => event.title), ["Lagos A", "Lagos B"]);
});

test("S05: the cheapest tier controls the maximum price and tierless events are excluded", () => {
  const store = createStore();
  makePublished(store, { title: "Affordable", priceKobo: 400000 });
  makePublished(store, { title: "Too Expensive", priceKobo: 800000 });
  const { event: mixedPrice } = makePublished(store, { title: "Two Tiers", priceKobo: 900000 });
  addTier(store, mixedPrice.id, { name: "Early Bird", priceKobo: 200000, capacity: 5 });
  makeDraft(store, { title: "No tickets" });
  const summaries = listEventSummaries(store, { publishedOnly: false });

  assert.deepEqual(searchEvents(summaries, { maxPriceCents: 500000 }, "price")
    .map((event) => event.title), ["Two Tiers", "Affordable"]);
});

test("S05: date sort orders earlier days first, then title and id on the same day", () => {
  const events = [
    { id: "z", title: "Zeta", city: "Lagos", venue: "Hall", date: "2026-12-05T09:00:00Z", tiers: [] },
    { id: "b", title: "Beta", city: "Lagos", venue: "Hall", date: "2026-12-05T21:00:00Z", tiers: [] },
    { id: "a", title: "Alpha", city: "Lagos", venue: "Hall", date: "2026-12-05T21:00:00Z", tiers: [] },
    { id: "0", title: "Alpha", city: "Lagos", venue: "Hall", date: "2026-12-05T12:00:00Z", tiers: [] },
    { id: "c", title: "Earlier", city: "Lagos", venue: "Hall", date: "2026-12-04", tiers: [] },
  ];

  assert.deepEqual(sortEvents(events, "date").map((event) => event.id), ["c", "0", "a", "b", "z"]);
});

test("S05: date range endpoints are inclusive and a date-only end includes the whole day", () => {
  const store = createStore();
  makePublished(store, { title: "Evening", date: "2026-12-05T17:00:00Z" });
  makePublished(store, { title: "Next Day", date: "2026-12-06T09:00:00Z" });

  assert.deepEqual(filterEvents(publicSummaries(store), {
    from: "2026-12-05", to: "2026-12-05",
  }).map((event) => event.title), ["Evening"]);
});

test("S05: fractional prices, invalid dates, and an unknown sort return VALIDATION", () => {
  const store = createStore();
  makePublished(store);
  const summaries = publicSummaries(store);

  assertDomainCode("VALIDATION", () => filterEvents(summaries, { from: "2026-02-30" }));
  assertDomainCode("VALIDATION", () => filterEvents(summaries, { maxPriceCents: 500000.5 }));
  assertDomainCode("VALIDATION", () => sortEvents(summaries, "popularity"));
});

test("S05: sorting and filtering return new lists and leave their input unchanged", () => {
  const store = createStore();
  makePublished(store, { title: "Later", date: "2026-12-06" });
  makePublished(store, { title: "Earlier", date: "2026-12-05" });
  const summaries = publicSummaries(store);
  const before = structuredClone(summaries);

  const filtered = filterEvents(summaries, { city: "Lagos" });
  const sorted = sortEvents(summaries, "date");
  const searched = searchEvents(summaries, { q: "later" }, "date");

  assert.notStrictEqual(filtered, summaries);
  assert.notStrictEqual(sorted, summaries);
  assert.notStrictEqual(searched, summaries);
  assert.deepEqual(summaries, before);
});

test("S05: availability sorting is descending and events without prices sort last", () => {
  const store = createStore();
  const { event, tier } = makePublished(store, {
    title: "Almost Full", capacity: 2, priceKobo: 500000,
  });
  bookTickets(store, {
    eventId: event.id, tierId: tier.id, attendeeName: "Ada", quantity: 1,
  });
  makePublished(store, { title: "Many Seats", capacity: 20, priceKobo: 900000 });
  const noPrice = {
    id: "no-price", title: "No Price", city: "Lagos", venue: "Hall",
    date: "2026-12-05", tiers: [],
  };
  const summaries = [...publicSummaries(store), noPrice];

  assert.deepEqual(sortEvents(summaries, "availability").map((event) => event.title), [
    "Many Seats", "Almost Full", "No Price",
  ]);
  assert.deepEqual(sortEvents(summaries, "price").map((event) => event.title), [
    "Almost Full", "Many Seats", "No Price",
  ]);
});

test("S05: onlyAvailable keeps events with at least one seat left", () => {
  const store = createStore();
  const { event, tier } = makePublished(store, { title: "Sold Out", capacity: 1 });
  bookTickets(store, {
    eventId: event.id, tierId: tier.id, attendeeName: "Ada", quantity: 1,
  });
  makePublished(store, { title: "Available", capacity: 2 });

  assert.deepEqual(filterEvents(publicSummaries(store), { onlyAvailable: true })
    .map((item) => item.title), ["Available"]);
});

test("mergeSort returns a new array and keeps equal items in their original order", () => {
  const values = [
    { key: 2, name: "first two" },
    { key: 1, name: "one" },
    { key: 2, name: "second two" },
  ];

  const sorted = mergeSort(values, (left, right) => left.key - right.key);

  assert.notStrictEqual(sorted, values);
  assert.deepEqual(sorted.map((item) => item.name), ["one", "first two", "second two"]);
  assert.deepEqual(values.map((item) => item.name), ["first two", "one", "second two"]);
});

test("empty event lists are valid for filtering, sorting, and combined search", () => {
  assert.deepEqual(filterEvents([], {}), []);
  assert.deepEqual(sortEvents([], "date"), []);
  assert.deepEqual(searchEvents([], {}, "price"), []);
  assert.deepEqual(mergeSort([], (left, right) => left - right), []);
});

test("S06: an attendee booking is pending, uses whole kobo, and reduces seats left", () => {
  const store = createStore();
  const { event, tier } = makePublished(store, { capacity: 3, priceKobo: 500000 });

  const booking = bookTickets(store, {
    eventId: event.id, tierId: tier.id, attendeeName: "Ada", quantity: 2,
  });

  assert.equal(booking.status, "pending");
  assert.equal(booking.totalKobo, 1000000);
  assert.equal(tier.capacity - tier.sold, 1);
});

test("S06: a sold-out booking fails without creating a booking or changing inventory", () => {
  const store = createStore();
  const { event, tier } = makePublished(store, { capacity: 3 });
  bookTickets(store, { eventId: event.id, tierId: tier.id, attendeeName: "Bayo", quantity: 2 });
  const bookingCount = store.bookingsById.size;
  const soldBefore = tier.sold;

  assertDomainCode("SOLD_OUT", () => bookTickets(store, {
    eventId: event.id, tierId: tier.id, attendeeName: "Chika", quantity: 2,
  }));

  assert.equal(tier.sold, soldBefore);
  assert.equal(store.bookingsById.size, bookingCount);
});

test("S06: invalid ticket quantities fail without mutation", () => {
  const store = createStore();
  const { event, tier } = makePublished(store, { capacity: 20 });

  for (const quantity of [0, -1, 1.5, 11]) {
    assertDomainCode("VALIDATION", () => bookTickets(store, {
      eventId: event.id, tierId: tier.id, attendeeName: "Ada", quantity,
    }));
  }

  assert.equal(tier.sold, 0);
  assert.equal(store.bookingsById.size, 0);
});

test("draft bookings are invalid and a repeated cancellation returns CONFLICT", () => {
  const store = createStore();
  const event = makeDraft(store);
  const tier = addTier(store, event.id, { name: "General", priceKobo: 500000, capacity: 3 });
  assertDomainCode("INVALID_STATE", () => bookTickets(store, {
    eventId: event.id, tierId: tier.id, attendeeName: "Ada", quantity: 1,
  }));

  publishEvent(store, event.id);
  const booking = bookTickets(store, {
    eventId: event.id, tierId: tier.id, attendeeName: "Ada", quantity: 1,
  });
  cancelBooking(store, booking.id);
  assertDomainCode("CONFLICT", () => cancelBooking(store, booking.id));
  assert.equal(tier.sold, 0);
});
