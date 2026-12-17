import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createApplication } from "../src/server.js";
import { MemoryRepository } from "../src/repositories/memory.js";

const TEST_SECRET = "build-7-test-secret-value-at-least-32-bytes";
const TEST_TICKET_SECRET = "build-9-ticket-test-secret-at-least-32-bytes";

// Start the real API on a free port and close it when the test completes.
async function startApi(t, options = {}) {
  const server = createApplication({
    repository: options.repository ?? new MemoryRepository(),
    paymentGateway: options.paymentGateway,
    tokenSecret: options.tokenSecret ?? TEST_SECRET,
    ticketTokenSecret: options.ticketTokenSecret ?? TEST_TICKET_SECRET,
    clock: options.clock,
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  }));
  return server.address().port;
}

// Send one request to the test server and parse its JSON response.
function request(port, method, path, options = {}) {
  return new Promise((resolve, reject) => {
    const headers = { ...options.headers };
    if (options.token) headers.Authorization = "Bearer " + options.token;
    if (options.body !== undefined) headers["Content-Type"] = "application/json";

    const clientRequest = http.request({ hostname: "127.0.0.1", port, method, path, headers }, (response) => {
      const chunks = [];
      response.on("data", (chunk) => chunks.push(chunk));
      response.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf8");
        resolve({ statusCode: response.statusCode, body: text ? JSON.parse(text) : null, text });
      });
    });
    clientRequest.on("error", reject);
    if (options.body !== undefined) clientRequest.write(JSON.stringify(options.body));
    clientRequest.end();
  });
}

// Sign up an API test account and return only its bearer token.
async function account(port, email, role) {
  const response = await request(port, "POST", "/api/auth/signup", {
    body: { email, password: "test-password-123", role },
  });
  assert.equal(response.statusCode, 201);
  return response.body.token;
}

// Check an API error has only the shared code and message fields.
function assertApiError(response, statusCode, code) {
  assert.equal(response.statusCode, statusCode);
  assert.deepEqual(Object.keys(response.body), ["error"]);
  assert.deepEqual(Object.keys(response.body.error), ["code", "message"]);
  assert.equal(response.body.error.code, code);
  assert.equal(typeof response.body.error.message, "string");
}

// Create the event details used by organizer API calls.
function eventDetails(title = "Lagos Tech Meetup") {
  return { title, city: "Lagos", venue: "Civic Centre", date: "2030-03-20" };
}

test("API supports organizer setup and attendee booking, payment, and cancellation", async (t) => {
  const repository = new MemoryRepository();
  let chargeCalls = 0;
  const paymentGateway = {
    async charge(options) {
      chargeCalls += 1;
      assert.equal(Object.hasOwn(options, "cardNumber"), false);
      return options.decline
        ? { status: "declined" }
        : { status: "succeeded", transactionId: "mock-transaction-1" };
    },
  };
  const paymentTime = "2029-03-19T14:25:00.000Z";
  const port = await startApi(t, {
    repository,
    paymentGateway,
    clock: { now: () => new Date(paymentTime) },
  });
  const organizer = await account(port, "organizer@example.test", "organizer");
  const attendee = await account(port, "attendee@example.test", "attendee");
  const anotherAttendee = await account(port, "second@example.test", "attendee");

  const created = await request(port, "POST", "/api/events", {
    token: organizer,
    body: eventDetails(),
  });
  assert.equal(created.statusCode, 201);
  const event = created.body.event;
  assert.equal(event.status, "draft");

  const added = await request(port, "POST", "/api/events/" + event.id + "/tiers", {
    token: organizer,
    body: { name: "General", priceKobo: 500000, capacity: 3 },
  });
  assert.equal(added.statusCode, 201);
  const tier = added.body.tier;
  assert.equal(tier.sold, 0);

  const published = await request(port, "POST", "/api/events/" + event.id + "/publish", {
    token: organizer,
  });
  assert.equal(published.statusCode, 200);
  assert.equal(published.body.event.status, "published");

  const search = await request(port, "GET", "/api/events?q=TECH&city=lagos&sortBy=date");
  assert.deepEqual(search.body.events.map((item) => item.id), [event.id]);
  const details = await request(port, "GET", "/api/events/" + event.id);
  assert.equal(details.body.event.id, event.id);

  const bookingResponse = await request(port, "POST", "/api/bookings", {
    token: attendee,
    body: { eventId: event.id, tierId: tier.id, quantity: 2 },
  });
  assert.equal(bookingResponse.statusCode, 201);
  const booking = bookingResponse.body.booking;
  assert.equal(booking.status, "pending");
  assert.equal(booking.totalKobo, 1000000);
  assert.ok(booking.reference);

  const soldOut = await request(port, "POST", "/api/bookings", {
    token: anotherAttendee,
    body: { eventId: event.id, tierId: tier.id, quantity: 2 },
  });
  assertApiError(soldOut, 409, "SOLD_OUT");
  assert.equal((await repository.getTier(tier.id)).sold, 2);

  const privateRead = await request(port, "GET", "/api/bookings/" + booking.reference, {
    token: anotherAttendee,
  });
  assertApiError(privateRead, 404, "NOT_FOUND");
  const otherList = await request(port, "GET", "/api/bookings", { token: anotherAttendee });
  assert.deepEqual(otherList.body.bookings, []);

  const decline = await request(port, "POST", "/api/bookings/" + booking.reference + "/pay", {
    token: attendee,
    body: { decline: true, cardNumber: "must-not-reach-gateway" },
  });
  assertApiError(decline, 402, "PAYMENT_DECLINED");
  assert.equal((await repository.getBookingByReference(booking.reference)).status, "pending");

  const paid = await request(port, "POST", "/api/bookings/" + booking.reference + "/pay", {
    token: attendee,
    body: { decline: false },
  });
  assert.equal(paid.body.booking.status, "paid");
  assert.equal(paid.body.booking.paidAt, paymentTime);
  assert.equal(paid.body.payment.status, "succeeded");
  assert.equal(chargeCalls, 2);
  const attendeeBookings = await request(port, "GET", "/api/bookings", { token: attendee });
  assert.equal(attendeeBookings.body.bookings[0].eventDate, event.date);
  assert.equal(attendeeBookings.body.bookings[0].paidAt, paymentTime);

  const paidAgain = await request(port, "POST", "/api/bookings/" + booking.reference + "/pay", {
    token: attendee,
    body: { decline: false },
  });
  assertApiError(paidAgain, 409, "INVALID_TRANSITION");
  assert.equal(chargeCalls, 2);

  const cancelledPaid = await request(port, "POST", "/api/bookings/" + booking.reference + "/cancel", {
    token: attendee,
  });
  assert.equal(cancelledPaid.statusCode, 200);
  assert.equal(cancelledPaid.body.booking.status, "refunded");
  assert.equal(cancelledPaid.body.booking.refundKobo, booking.totalKobo);
  const refundedBookings = await request(port, "GET", "/api/bookings", { token: attendee });
  const refundedBooking = refundedBookings.body.bookings.find((item) => item.reference === booking.reference);
  assert.equal(refundedBooking.status, "refunded");
  assert.equal(refundedBooking.refundKobo, booking.totalKobo);
  const cancelledAgain = await request(port, "POST", "/api/bookings/" + booking.reference + "/cancel", {
    token: attendee,
  });
  assertApiError(cancelledAgain, 409, "CONFLICT");

  const retryBooking = await request(port, "POST", "/api/bookings", {
    token: attendee,
    body: { eventId: event.id, tierId: tier.id, quantity: 1 },
  });
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const retry = await request(port, "POST", "/api/bookings/" + retryBooking.body.booking.reference + "/pay", {
      token: attendee,
      body: { decline: true },
    });
    assertApiError(retry, 402, "PAYMENT_DECLINED");
  }
  assert.equal((await repository.getBookingByReference(retryBooking.body.booking.reference)).paymentAttempts, 3);
  const callsAfterThreeAttempts = chargeCalls;
  const exhausted = await request(port, "POST", "/api/bookings/" + retryBooking.body.booking.reference + "/pay", {
    token: attendee,
    body: { decline: false },
  });
  assertApiError(exhausted, 409, "PAYMENT_ATTEMPTS_EXHAUSTED");
  assert.equal(chargeCalls, callsAfterThreeAttempts);
});

test("API enforces roles, event ownership, and private attendee booking access", async (t) => {
  const repository = new MemoryRepository();
  const port = await startApi(t, { repository });
  const organizer = await account(port, "owner@example.test", "organizer");
  const otherOrganizer = await account(port, "other-owner@example.test", "organizer");
  const attendee = await account(port, "buyer@example.test", "attendee");
  const otherAttendee = await account(port, "other-buyer@example.test", "attendee");

  const missingToken = await request(port, "POST", "/api/events", {
    body: eventDetails(),
  });
  assertApiError(missingToken, 401, "UNAUTHENTICATED");
  const oldHeader = await request(port, "POST", "/api/events", {
    headers: { "x-user-id": "owner@example.test" },
    body: eventDetails(),
  });
  assertApiError(oldHeader, 401, "UNAUTHENTICATED");

  const invalid = await request(port, "POST", "/api/events", {
    token: organizer,
    body: { ...eventDetails(), title: "" },
  });
  assertApiError(invalid, 400, "VALIDATION");
  assert.equal((await repository.listEvents()).length, 0);

  const attendeeCreate = await request(port, "POST", "/api/events", {
    token: attendee,
    body: eventDetails(),
  });
  assertApiError(attendeeCreate, 403, "FORBIDDEN");

  const created = await request(port, "POST", "/api/events", {
    token: organizer,
    body: eventDetails(),
  });
  const event = created.body.event;
  assert.deepEqual((await request(port, "GET", "/api/events")).body.events, []);

  const noTierPublish = await request(port, "POST", "/api/events/" + event.id + "/publish", {
    token: organizer,
  });
  assertApiError(noTierPublish, 409, "INVALID_STATE");

  const foreignTier = await request(port, "POST", "/api/events/" + event.id + "/tiers", {
    token: otherOrganizer,
    body: { name: "General", priceKobo: 500000, capacity: 3 },
  });
  assertApiError(foreignTier, 403, "FORBIDDEN");

  const added = await request(port, "POST", "/api/events/" + event.id + "/tiers", {
    token: organizer,
    body: { name: "General", priceKobo: 500000, capacity: 3 },
  });
  const tier = added.body.tier;
  assertApiError(await request(port, "GET", "/api/organizer/events", { token: attendee }), 403, "FORBIDDEN");
  const published = await request(port, "POST", "/api/events/" + event.id + "/publish", {
    token: organizer,
  });
  assert.equal(published.body.event.status, "published");

  assertApiError(await request(port, "GET", "/api/events?maxPriceCents=500000.5"), 400, "VALIDATION");
  const unavailable = await request(port, "POST", "/api/bookings", {
    token: attendee,
    body: { eventId: event.id, tierId: tier.id, quantity: 0 },
  });
  assertApiError(unavailable, 400, "VALIDATION");

  const booking = await request(port, "POST", "/api/bookings", {
    token: attendee,
    body: { eventId: event.id, tierId: tier.id, quantity: 2 },
  });
  const reference = booking.body.booking.reference;
  assertApiError(await request(port, "GET", "/api/bookings/" + reference, {
    token: otherAttendee,
  }), 404, "NOT_FOUND");
  assert.deepEqual((await request(port, "GET", "/api/bookings", {
    token: otherAttendee,
  })).body.bookings, []);
  assertApiError(await request(port, "POST", "/api/bookings/" + reference + "/cancel", {
    token: otherAttendee,
  }), 404, "NOT_FOUND");

  const cancelled = await request(port, "POST", "/api/bookings/" + reference + "/cancel", {
    token: attendee,
  });
  assert.equal(cancelled.body.booking.status, "cancelled");
  assert.equal((await repository.getTier(tier.id)).sold, 0);
  assertApiError(await request(port, "POST", "/api/bookings/" + reference + "/pay", {
    token: attendee,
    body: { decline: false },
  }), 409, "INVALID_TRANSITION");

  assertApiError(await request(port, "POST", "/api/events/" + event.id + "/unpublish", {
    token: otherOrganizer,
  }), 403, "FORBIDDEN");
  const unpublished = await request(port, "POST", "/api/events/" + event.id + "/unpublish", {
    token: organizer,
  });
  assert.equal(unpublished.body.event.status, "draft");
  assert.deepEqual((await request(port, "GET", "/api/events")).body.events, []);
});

test("organizers can edit their draft events and tiers", async (t) => {
  const repository = new MemoryRepository();
  const port = await startApi(t, { repository });
  const organizer = await account(port, "draft-owner@example.test", "organizer");
  const otherOrganizer = await account(port, "draft-other@example.test", "organizer");

  const created = await request(port, "POST", "/api/events", {
    token: organizer,
    body: eventDetails("Editable event"),
  });
  const event = created.body.event;

  const foreignEventEdit = await request(port, "PATCH", "/api/events/" + event.id, {
    token: otherOrganizer,
    body: { title: "Not allowed", city: "Lagos", venue: "Hall", date: "2030-05-01" },
  });
  assertApiError(foreignEventEdit, 403, "FORBIDDEN");

  const editedEvent = await request(port, "PATCH", "/api/events/" + event.id, {
    token: organizer,
    body: { title: "Renamed event", city: "Abuja", venue: "New Hall", date: "2030-05-02" },
  });
  assert.equal(editedEvent.statusCode, 200);
  assert.equal(editedEvent.body.event.title, "Renamed event");

  const added = await request(port, "POST", "/api/events/" + event.id + "/tiers", {
    token: organizer,
    body: { name: "General", priceKobo: 500000, capacity: 3 },
  });
  const tier = added.body.tier;

  const foreignTierEdit = await request(port, "PATCH",
    "/api/events/" + event.id + "/tiers/" + tier.id, {
      token: otherOrganizer,
      body: { name: "VIP", priceKobo: 900000, capacity: 5 },
    });
  assertApiError(foreignTierEdit, 403, "FORBIDDEN");

  const editedTier = await request(port, "PATCH",
    "/api/events/" + event.id + "/tiers/" + tier.id, {
      token: organizer,
      body: { name: "Early Bird", priceKobo: 450000, capacity: 5 },
    });
  assert.equal(editedTier.statusCode, 200);
  assert.equal(editedTier.body.tier.name, "Early Bird");
  assert.equal(editedTier.body.tier.priceKobo, 450000);
  assert.equal(editedTier.body.tier.capacity, 5);

  await request(port, "POST", "/api/events/" + event.id + "/publish", { token: organizer });
  assertApiError(await request(port, "PATCH", "/api/events/" + event.id, {
    token: organizer,
    body: { title: "Too late", city: "Abuja", venue: "Hall", date: "2030-05-03" },
  }), 409, "INVALID_STATE");
});

test("Build 8 API previews refunds, offers a freed seat, and accepts the waitlist offer", async (t) => {
  const repository = new MemoryRepository();
  const clock = { now: () => new Date("2030-01-01T00:00:00.000Z") };
  const port = await startApi(t, { repository, clock });
  const organizer = await account(port, "build8-organizer@example.test", "organizer");
  const first = await account(port, "build8-first@example.test", "attendee");
  const next = await account(port, "build8-next@example.test", "attendee");
  const eventResponse = await request(port, "POST", "/api/events", {
    token: organizer, body: { ...eventDetails("Build 8 event"), date: "2030-02-01T00:00:00.000Z" },
  });
  const event = eventResponse.body.event;
  const tierResponse = await request(port, "POST", "/api/events/" + event.id + "/tiers", {
    token: organizer, body: { name: "General", priceKobo: 1001, capacity: 1 },
  });
  const tier = tierResponse.body.tier;
  await request(port, "POST", "/api/events/" + event.id + "/publish", { token: organizer });
  const booked = await request(port, "POST", "/api/bookings", {
    token: first, body: { eventId: event.id, tierId: tier.id, quantity: 1 },
  });
  const reference = booked.body.booking.reference;
  await request(port, "POST", "/api/bookings/" + reference + "/pay", {
    token: first, body: { decline: false },
  });
  const joined = await request(port, "POST", "/api/waitlist", {
    token: next, body: { eventId: event.id, tierId: tier.id },
  });
  assert.equal(joined.statusCode, 201);
  assertApiError(await request(port, "POST", "/api/waitlist", {
    token: next, body: { eventId: event.id, tierId: tier.id },
  }), 409, "ALREADY_ON_WAITLIST");

  const quote = await request(port, "GET", "/api/bookings/" + reference + "/refund", { token: first });
  assert.equal(quote.body.refundKobo, 1001);
  assert.equal((await repository.getTier(tier.id)).sold, 1, "preview does not release the seat");
  const cancelled = await request(port, "POST", "/api/bookings/" + reference + "/cancel", { token: first });
  assert.equal(cancelled.body.booking.status, "refunded");

  const offers = await request(port, "GET", "/api/waitlist/offers", { token: next });
  assert.equal(offers.body.offers.length, 1);
  assert.equal(offers.body.offers[0].id, joined.body.entry.id);
  assert.equal((await repository.getTier(tier.id)).sold, 1, "the offer reserves the freed seat");
  const accepted = await request(port, "POST", "/api/waitlist/" + joined.body.entry.id + "/accept", { token: next });
  assert.equal(accepted.statusCode, 201);
  assert.equal(accepted.body.booking.status, "pending");
  assert.equal(accepted.body.booking.totalKobo, 1001);
});

test("API uses the standard JSON 404 shape for unknown routes", async (t) => {
  const port = await startApi(t);
  const response = await request(port, "GET", "/api/missing");
  assertApiError(response, 404, "NOT_FOUND");
});
