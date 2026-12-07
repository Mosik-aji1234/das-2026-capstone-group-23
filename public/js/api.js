import { mockBookings, mockEvents } from "./mockData.js";

const HOLD_TIME_MS = 10 * 60 * 1000;
let nextBookingNumber = 1;

// Copy mock records so callers cannot change the sample data by accident.
function copy(record) {
  return structuredClone(record);
}

// Create an API-shaped error for the page to display.
function apiError(code, message) {
  return { error: { code, message } };
}

// Release seats when an unpaid mock booking reaches the end of its hold.
function expireHolds(now = Date.now()) {
  for (const booking of mockBookings.values()) {
    if (booking.status !== "pending" || booking.expiresAt > now) continue;
    const event = mockEvents.find((item) => item.id === booking.eventId);
    const tier = event?.tiers.find((item) => item.id === booking.tierId);
    if (tier) tier.sold = Math.max(0, tier.sold - booking.quantity);
    booking.status = "cancelled";
  }
}

// Add the calculated remaining ticket count to an event summary.
function summarizeEvent(event) {
  const tiers = event.tiers.map((tier) => ({
    ...copy(tier),
    available: tier.capacity - tier.sold,
  }));
  return {
    id: event.id,
    title: event.title,
    city: event.city,
    venue: event.venue,
    date: event.date,
    status: event.status,
    kind: event.kind,
    description: event.description,
    tiers,
    totalAvailable: tiers.reduce((total, tier) => total + tier.available, 0),
  };
}

// Confirm that a filter value is a real ISO calendar date.
function isDateOnly(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00.000Z");
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

// Return a published event list filtered and sorted like the API response.
export async function listEvents(criteria = {}) {
  expireHolds();
  const query = String(criteria.q ?? "").trim().toLocaleLowerCase();
  const city = String(criteria.city ?? "").trim().toLocaleLowerCase();
  let events = mockEvents.filter((event) => event.status === "published");

  if (query) {
    events = events.filter((event) =>
      (event.title + " " + event.venue).toLocaleLowerCase().includes(query));
  }
  if (city) events = events.filter((event) => event.city.toLocaleLowerCase() === city);
  for (const key of ["from", "to"]) {
    if (criteria[key] && !isDateOnly(criteria[key])) {
      throw apiError("VALIDATION", "Event date filters must be real YYYY-MM-DD dates.");
    }
  }
  if (criteria.from && criteria.to && criteria.from > criteria.to) {
    throw apiError("VALIDATION", "The start date must be on or before the end date.");
  }
  if (criteria.from) events = events.filter((event) => event.date.slice(0, 10) >= criteria.from);
  if (criteria.to) events = events.filter((event) => event.date.slice(0, 10) <= criteria.to);
  if (criteria.maxPriceCents !== undefined
    && (!Number.isSafeInteger(criteria.maxPriceCents) || criteria.maxPriceCents < 0)) {
    throw apiError("VALIDATION", "Maximum price must be a whole number of kobo.");
  }
  if (Number.isSafeInteger(criteria.maxPriceCents)) {
    events = events.filter((event) => event.tiers.length > 0
      && Math.min(...event.tiers.map((tier) => tier.priceKobo)) <= criteria.maxPriceCents);
  }
  if (criteria.onlyAvailable === true) {
    events = events.filter((event) => event.tiers.some((tier) => tier.sold < tier.capacity));
  }

  const sortBy = criteria.sortBy ?? "date";
  if (!["date", "price", "availability"].includes(sortBy)) {
    throw apiError("VALIDATION", "Choose a supported event sort order.");
  }
  const summaries = events.map(summarizeEvent);
  summaries.sort((first, second) => {
    if (sortBy === "price") {
      const firstPrice = Math.min(...first.tiers.map((tier) => tier.priceKobo));
      const secondPrice = Math.min(...second.tiers.map((tier) => tier.priceKobo));
      return firstPrice - secondPrice || first.title.localeCompare(second.title);
    }
    if (sortBy === "availability") {
      return second.totalAvailable - first.totalAvailable || first.title.localeCompare(second.title);
    }
    const dayOrder = first.date.slice(0, 10).localeCompare(second.date.slice(0, 10));
    return dayOrder || first.title.localeCompare(second.title) || first.id.localeCompare(second.id);
  });

  return { events: summaries };
}

// Return one event with its current tier availability.
export async function getEvent(eventId) {
  expireHolds();
  const event = mockEvents.find((item) => item.id === eventId && item.status === "published");
  if (!event) throw apiError("NOT_FOUND", "This event could not be found.");
  return { event: summarizeEvent(event) };
}

// Reserve seats in mock data and return a pending booking with a ten-minute hold.
export async function createBooking(details) {
  expireHolds();
  if (!details || typeof details !== "object" || Array.isArray(details)) {
    throw apiError("VALIDATION", "Ticket booking details are required.");
  }
  const event = mockEvents.find((item) => item.id === details?.eventId && item.status === "published");
  const tier = event?.tiers.find((item) => item.id === details?.tierId);
  if (!event || !tier) throw apiError("NOT_FOUND", "That event or ticket tier could not be found.");
  if (!Number.isInteger(details.quantity) || details.quantity < 1 || details.quantity > 10) {
    throw apiError("VALIDATION", "Choose between 1 and 10 tickets.");
  }
  if (tier.capacity - tier.sold < details.quantity) {
    throw apiError("SOLD_OUT", "There are not enough tickets left in this tier.");
  }

  const now = Date.now();
  const booking = {
    id: "mock-booking-" + nextBookingNumber,
    reference: "DEMO-" + String(nextBookingNumber).padStart(5, "0"),
    eventId: event.id,
    tierId: tier.id,
    userId: "browser-attendee",
    attendeeName: "Guest attendee",
    quantity: details.quantity,
    totalKobo: tier.priceKobo * details.quantity,
    status: "pending",
    expiresAt: now + HOLD_TIME_MS,
  };
  nextBookingNumber += 1;
  tier.sold += booking.quantity;
  mockBookings.set(booking.reference, booking);
  return { booking: copy(booking) };
}

// Confirm a booking or return a retryable error for the mock declined card code.
export async function pay(reference, cardDetails = {}) {
  expireHolds();
  const booking = mockBookings.get(reference);
  if (!booking) throw apiError("NOT_FOUND", "This booking could not be found.");
  if (booking.status !== "pending") {
    throw apiError("INVALID_TRANSITION", "This booking is no longer awaiting payment.");
  }
  if (String(cardDetails.cardCode ?? "").trim() === "4000") {
    throw apiError("PAYMENT_DECLINED", "That mock card was declined. Try again with another code.");
  }

  booking.status = "paid";
  booking.paymentTransactionId = "mock-transaction-" + reference;
  return { booking: copy(booking), payment: { status: "succeeded" } };
}

// Release a booking's reserved seats when its countdown expires.
export async function cancelBooking(reference) {
  const booking = mockBookings.get(reference);
  if (!booking || booking.status !== "pending") return { booking: booking ? copy(booking) : null };
  const event = mockEvents.find((item) => item.id === booking.eventId);
  const tier = event?.tiers.find((item) => item.id === booking.tierId);
  if (tier) tier.sold = Math.max(0, tier.sold - booking.quantity);
  booking.status = "cancelled";
  return { booking: copy(booking) };
}
