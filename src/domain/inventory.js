import { DomainError } from "./errors.js";
import { newId, newReference } from "./ids.js";
import { Queue } from "./waitlistQueue.js";
import { isEventExpired } from "./refundPolicy.js";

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

// Check ISO date-only strings and ISO timestamps without accepting impossible dates.
function isValidIsoDate(value) {
  const datePart = value.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datePart)) return false;

  const parsedDay = new Date(`${datePart}T00:00:00.000Z`);
  if (Number.isNaN(parsedDay.getTime()) || parsedDay.toISOString().slice(0, 10) !== datePart) {
    return false;
  }

  if (value.length === 10) return true;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) {
    return false;
  }

  return Number.isFinite(Date.parse(value));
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
  if (!isValidIsoDate(date)) {
    throw new DomainError("VALIDATION", "Event date must be a real ISO date or timestamp.");
  }

  const event = { id: newId(), title, city, venue, date, status: "draft", tierIds: [] };
  store.events.set(event.id, event);
  return event;
}

// Edit the details of a draft event.
export function editEvent(store, eventId, details) {
  requireStore(store);
  const event = findEvent(store, requireText(eventId, "Event id"));
  if (event.status !== "draft") {
    throw new DomainError("INVALID_STATE", "Only draft events can be edited.");
  }
  if (!details || typeof details !== "object" || Array.isArray(details)) {
    throw new DomainError("VALIDATION", "Event details are required.");
  }

  event.title = requireText(details.title, "Event title");
  event.city = requireText(details.city, "Event city");
  event.venue = requireText(details.venue, "Event venue");
  event.date = requireText(details.date, "Event date");
  if (!isValidIsoDate(event.date)) {
    throw new DomainError("VALIDATION", "Event date must be a real ISO date or timestamp.");
  }
  return event;
}

export const updateEvent = editEvent;

// Publish an event only after its organizer has added at least one ticket tier.
export function publishEvent(store, eventId) {
  requireStore(store);
  const event = findEvent(store, requireText(eventId, "Event id"));
  if (event.tierIds.length === 0) {
    throw new DomainError("INVALID_STATE", "An event needs at least one ticket tier before publishing.");
  }

  event.status = "published";
  return event;
}

// Return a published event to draft so it is hidden from public search.
export function unpublishEvent(store, eventId) {
  requireStore(store);
  const event = findEvent(store, requireText(eventId, "Event id"));
  event.status = "draft";
  return event;
}

// Build fresh event summaries for public search or the organizer's draft list.
export function listEventSummaries(store, options = {}) {
  requireStore(store);
  if (!options || typeof options !== "object" || Array.isArray(options)) {
    throw new DomainError("VALIDATION", "List options must be an object.");
  }
  const { publishedOnly = true, now = new Date() } = options;
  if (typeof publishedOnly !== "boolean") {
    throw new DomainError("VALIDATION", "publishedOnly must be true or false.");
  }

  const summaries = [];
  for (const event of store.events.values()) {
    if (publishedOnly && event.status !== "published") continue;

    const tiers = event.tierIds.map((tierId) => {
      const tier = store.tiers.get(tierId);
      return {
        id: tier.id,
        name: tier.name,
        priceKobo: tier.priceKobo,
        capacity: tier.capacity,
        sold: tier.sold,
        available: tier.capacity - tier.sold,
      };
    });

    summaries.push({
      id: event.id,
      title: event.title,
      city: event.city,
      venue: event.venue,
      date: event.date,
      status: event.status === "published" && isEventExpired(event.date, now)
        ? "expired"
        : event.status,
      tiers,
      totalAvailable: tiers.reduce((total, tier) => total + tier.available, 0),
    });
  }
  return summaries;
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

// Edit one ticket tier while its event remains a draft.
export function editTier(store, eventId, tierId, details) {
  requireStore(store);
  const event = findEvent(store, requireText(eventId, "Event id"));
  if (event.status !== "draft") {
    throw new DomainError("INVALID_STATE", "Ticket tiers can only be edited on draft events.");
  }
  const tier = findTier(store, event, requireText(tierId, "Tier id"));
  if (!details || typeof details !== "object" || Array.isArray(details)) {
    throw new DomainError("VALIDATION", "Ticket tier details are required.");
  }

  const name = requireText(details.name, "Tier name");
  if (!Number.isSafeInteger(details.priceKobo) || details.priceKobo < 0) {
    throw new DomainError("VALIDATION", "Ticket price must be a whole number of kobo.");
  }
  requirePositiveInteger(details.capacity, "Ticket capacity");
  if (details.capacity < tier.sold) {
    throw new DomainError("INVALID_STATE", "Ticket capacity cannot be less than the number already sold.");
  }

  tier.name = name;
  tier.priceKobo = details.priceKobo;
  tier.capacity = details.capacity;
  return tier;
}

export const updateTier = editTier;

// Reserve tickets only after all inputs and capacity have passed validation.
export function bookTickets(store, details) {
  requireStore(store);
  if (!details || typeof details !== "object" || Array.isArray(details)) {
    throw new DomainError("VALIDATION", "Booking details are required.");
  }

  const event = findEvent(store, requireText(details.eventId, "Event id"));
  if (event.status !== "published") {
    throw new DomainError("INVALID_STATE", "Tickets can only be booked for published events.");
  }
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
    status: "pending",
  };

  tier.sold += booking.quantity;
  store.bookingsById.set(booking.id, booking);
  store.bookingsByReference.set(booking.reference, booking);
  return booking;
}

// Cancel a pending booking once and release its seats.
export function cancelBooking(store, bookingId) {
  requireStore(store);
  const id = requireText(bookingId, "Booking id");
  const booking = store.bookingsById.get(id);
  if (!booking) throw new DomainError("NOT_FOUND", `Booking ${id} was not found.`);
  if (booking.status !== "pending") {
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
