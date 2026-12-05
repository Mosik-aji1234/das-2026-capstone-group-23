import { DomainError } from "./errors.js";
import { newId, newReference } from "./ids.js";
import { Queue } from "./waitlistQueue.js";

// Create the in-memory collections used by the terminal Build 1 domain.
export function createStore() {
  return {
    events: new Map(),
    tiers: new Map(),
    bookingsById: new Map(),
    bookingsByReference: new Map(),
    waitlists: new Map(),
  };
}

// Reject incomplete stores before any domain operation changes state.
function requireStore(store) {
  if (!store || !(store.events instanceof Map) || !(store.tiers instanceof Map)
    || !(store.bookingsById instanceof Map) || !(store.bookingsByReference instanceof Map)
    || !(store.waitlists instanceof Map)) {
    throw new DomainError("VALIDATION", "A valid booking store is required.");
  }
}

// Validate and trim text used for names, dates, and identifiers.
function requireText(value, label) {
  if (typeof value !== "string" || value.trim() === "") {
    throw new DomainError("VALIDATION", `${label} must be a non-empty string.`);
  }
  return value.trim();
}

// Validate capacities and other values that must be positive whole numbers.
function requirePositiveInteger(value, label) {
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new DomainError("VALIDATION", `${label} must be a positive whole number.`);
  }
}

// Find an event or report a domain-level not-found error.
function findEvent(store, eventId) {
  const event = store.events.get(eventId);
  if (!event) throw new DomainError("NOT_FOUND", `Event ${eventId} was not found.`);
  return event;
}

// Make sure a tier exists and belongs to the event being changed.
function findTier(store, event, tierId) {
  const tier = store.tiers.get(tierId);
  if (!tier || tier.eventId !== event.id) {
    throw new DomainError("NOT_FOUND", `Ticket tier ${tierId} was not found for this event.`);
  }
  return tier;
}

// Retry if a randomly generated reference is already in use.
function createUniqueReference(store) {
  let reference = newReference();
  while (store.bookingsByReference.has(reference)) reference = newReference();
  return reference;
}

// Save an event with a title, city, venue and a real calendar date.
export function createEvent(store, details) {
  requireStore(store);
  if (!details || typeof details !== "object" || Array.isArray(details)) {
    throw new DomainError("VALIDATION", "Event details are required.");
  }

  const title = requireText(details.title, "Event title");
  const city = requireText(details.city, "Event city");
  const venue = requireText(details.venue, "Event venue");
  const date = requireText(details.date, "Event date");
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);

  if (!dateMatch) throw new DomainError("VALIDATION", "Event date must use YYYY-MM-DD.");
  const parsedDate = new Date(`${date}T00:00:00.000Z`);
  if (Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date) {
    throw new DomainError("VALIDATION", "Event date must be a real calendar date.");
  }

  const event = { id: newId(), title, city, venue, date, tierIds: [] };
  store.events.set(event.id, event);
  return event;
}

// Add a ticket tier; prices are whole kobo and capacity is a positive integer.
export function addTier(store, eventId, details) {
  requireStore(store);
  const event = findEvent(store, requireText(eventId, "Event id"));
  if (!details || typeof details !== "object" || Array.isArray(details)) {
    throw new DomainError("VALIDATION", "Ticket tier details are required.");
  }

  const name = requireText(details.name, "Tier name");
  if (!Number.isSafeInteger(details.priceKobo) || details.priceKobo < 0) {
    throw new DomainError("VALIDATION", "Ticket price must be a whole number of kobo.");
  }
  requirePositiveInteger(details.capacity, "Ticket capacity");

  const tier = {
    id: newId(),
    eventId: event.id,
    name,
    priceKobo: details.priceKobo,
    capacity: details.capacity,
    sold: 0,
  };
  event.tierIds.push(tier.id);
  store.tiers.set(tier.id, tier);
  store.waitlists.set(tier.id, new Queue());
  return tier;
}

// Reserve tickets only after all inputs and capacity have passed validation.
export function bookTickets(store, details) {
  requireStore(store);
  if (!details || typeof details !== "object" || Array.isArray(details)) {
    throw new DomainError("VALIDATION", "Booking details are required.");
  }

  const event = findEvent(store, requireText(details.eventId, "Event id"));
  const tier = findTier(store, event, requireText(details.tierId, "Tier id"));
  const attendeeName = requireText(details.attendeeName, "Attendee name");
  if (!Number.isSafeInteger(details.quantity) || details.quantity < 1 || details.quantity > 10) {
    throw new DomainError("VALIDATION", "Ticket quantity must be a whole number from 1 to 10.");
  }
  const totalKobo = tier.priceKobo * details.quantity;
  if (!Number.isSafeInteger(totalKobo)) {
    throw new DomainError("VALIDATION", "The booking total is too large.");
  }
  if (tier.capacity - tier.sold < details.quantity) {
    throw new DomainError("SOLD_OUT", `Only ${tier.capacity - tier.sold} seat(s) remain.`);
  }

  // Prepare the booking before changing inventory, so failed creation sells no seats.
  const booking = {
    id: newId(),
    reference: createUniqueReference(store),
    eventId: event.id,
    tierId: tier.id,
    attendeeName,
    quantity: details.quantity,
    totalKobo,
    status: "active",
  };

  tier.sold += booking.quantity;
  store.bookingsById.set(booking.id, booking);
  store.bookingsByReference.set(booking.reference, booking);
  return booking;
}

// Cancel an active booking once and release its seats.
export function cancelBooking(store, bookingId) {
  requireStore(store);
  const id = requireText(bookingId, "Booking id");
  const booking = store.bookingsById.get(id);
  if (!booking) throw new DomainError("NOT_FOUND", `Booking ${id} was not found.`);
  if (booking.status !== "active") {
    throw new DomainError("CONFLICT", "This booking has already been cancelled.");
  }

  const tier = store.tiers.get(booking.tierId);
  if (!tier || tier.sold < booking.quantity) {
    throw new DomainError("CONFLICT", "Ticket inventory is inconsistent; seats were not released.");
  }

  tier.sold -= booking.quantity;
  booking.status = "cancelled";
  return booking;
}

// Find a booking by its reference in O(1) average time with Map.get().
export function findBookingByReference(store, reference) {
  requireStore(store);
  const code = requireText(reference, "Booking reference");
  const booking = store.bookingsByReference.get(code);
  if (!booking) throw new DomainError("NOT_FOUND", `Booking ${code} was not found.`);
  return booking;
}

// Add an attendee to the end of a sold-out tier's first-in-first-out waitlist.
export function joinWaitlist(store, details) {
  requireStore(store);
  if (!details || typeof details !== "object" || Array.isArray(details)) {
    throw new DomainError("VALIDATION", "Waitlist details are required.");
  }

  const event = findEvent(store, requireText(details.eventId, "Event id"));
  const tier = findTier(store, event, requireText(details.tierId, "Tier id"));
  const attendeeName = requireText(details.attendeeName, "Attendee name");
  if (tier.capacity - tier.sold > 0) {
    throw new DomainError("CONFLICT", "Join the waitlist only when this tier is sold out.");
  }

  const entry = { id: newId(), eventId: event.id, tierId: tier.id, attendeeName };
  store.waitlists.get(tier.id).enqueue(entry);
  return entry;
}

// Return the person currently at the front without removing them from the queue.
export function getNextWaitlistEntry(store, tierId) {
  requireStore(store);
  const id = requireText(tierId, "Tier id");
  if (!store.tiers.has(id)) throw new DomainError("NOT_FOUND", `Ticket tier ${id} was not found.`);
  return store.waitlists.get(id).peek();
}
