import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createApplication } from "../src/server.js";
import { MemoryRepository } from "../src/repositories/memory.js";

// Start the real API on a free port and close it when the test completes.
async function startApi(t, options = {}) {
  const server = createApplication(options);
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
    const headers = {};
    if (options.userId) headers["x-user-id"] = options.userId;
    if (options.body !== undefined) headers["Content-Type"] = "application/json";

    const clientRequest = http.request({
      hostname: "127.0.0.1",
      port,
      method,
      path,
      headers,
    }, (response) => {
      const chunks = [];
      response.on("data", (chunk) => chunks.push(chunk));
      response.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf8");
        resolve({
          statusCode: response.statusCode,
          body: text ? JSON.parse(text) : null,
          text,
        });
      });
    });
    clientRequest.on("error", reject);
    if (options.body !== undefined) clientRequest.write(JSON.stringify(options.body));
    clientRequest.end();
  });
}

// Check an API error has only the shared code and message fields.
function assertApiError(response, statusCode, code) {
  assert.equal(response.statusCode, statusCode);
  assert.deepEqual(Object.keys(response.body), ["error"]);
  assert.deepEqual(Object.keys(response.body.error), ["code", "message"]);
  assert.equal(response.body.error.code, code);
  assert.equal(typeof response.body.error.message, "string");
}

// Create the same event shape used by the curl examples.
function eventDetails(title = "Lagos Tech Meetup") {
  return { title, city: "Lagos", venue: "Civic Centre", date: "2027-03-20" };
}

test("API supports organizer event setup, public search, attendee booking, pay, and cancel", async (t) => {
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
  const port = await startApi(t, { repository, paymentGateway });

  const created = await request(port, "POST", "/api/events", {
    userId: "organizer-1",
    body: eventDetails(),
  });
  assert.equal(created.statusCode, 201);
  const event = created.body.event;
  assert.equal(event.status, "draft");
  assert.equal(event.organizerId, "organizer-1");

  const added = await request(port, "POST", "/api/events/" + event.id + "/tiers", {
    userId: "organizer-1",
    body: { name: "General", priceKobo: 500000, capacity: 3 },
  });
  assert.equal(added.statusCode, 201);
  const tier = added.body.tier;
  assert.equal(tier.sold, 0);

  const published = await request(port, "POST", "/api/events/" + event.id + "/publish", {
    userId: "organizer-1",
  });
  assert.equal(published.statusCode, 200);
  assert.equal(published.body.event.status, "published");

  const search = await request(port, "GET", "/api/events?q=TECH&city=lagos&sortBy=date");
  assert.equal(search.statusCode, 200);
  assert.deepEqual(search.body.events.map((item) => item.id), [event.id]);

  const bookingResponse = await request(port, "POST", "/api/bookings", {
    userId: "attendee-1",
    body: { eventId: event.id, tierId: tier.id, quantity: 2 },
  });
  assert.equal(bookingResponse.statusCode, 201);
  const booking = bookingResponse.body.booking;
  assert.equal(booking.status, "pending");
  assert.equal(booking.totalKobo, 1000000);
  assert.ok(booking.reference);

  const soldOut = await request(port, "POST", "/api/bookings", {
    userId: "attendee-2",
    body: { eventId: event.id, tierId: tier.id, quantity: 2 },
  });
  assertApiError(soldOut, 409, "SOLD_OUT");
  assert.equal((await repository.getTier(tier.id)).sold, 2);

  const decline = await request(port, "POST", "/api/bookings/" + booking.reference + "/pay", {
    userId: "attendee-1",
    body: { decline: true, cardNumber: "must-not-reach-gateway" },
  });
  assertApiError(decline, 402, "PAYMENT_DECLINED");
  assert.equal((await repository.getBookingByReference(booking.reference)).status, "pending");

  const paid = await request(port, "POST", "/api/bookings/" + booking.reference + "/pay", {
    userId: "attendee-1",
    body: { decline: false },
  });
  assert.equal(paid.statusCode, 200);
  assert.equal(paid.body.booking.status, "paid");
  assert.equal(paid.body.booking.reference, booking.reference);
  assert.equal(paid.body.payment.status, "succeeded");
  assert.equal(chargeCalls, 2);

  const paidAgain = await request(port, "POST", "/api/bookings/" + booking.reference + "/pay", {
    userId: "attendee-1",
    body: { decline: false },
  });
  assertApiError(paidAgain, 409, "INVALID_TRANSITION");
  assert.equal(chargeCalls, 2);

  const cancelledPaid = await request(port, "POST", "/api/bookings/" + booking.reference + "/cancel", {
    userId: "attendee-1",
  });
  assertApiError(cancelledPaid, 409, "INVALID_TRANSITION");
});

test("API covers ownership, draft hiding, validation, unpaid cancellation, and unpublishing", async (t) => {
  const repository = new MemoryRepository();
  const port = await startApi(t, { repository });

  const missingIdentity = await request(port, "POST", "/api/events", {
    body: eventDetails(),
  });
  assertApiError(missingIdentity, 401, "AUTHENTICATION_REQUIRED");

  const invalid = await request(port, "POST", "/api/events", {
    userId: "organizer-1",
    body: { ...eventDetails(), title: "" },
  });
  assertApiError(invalid, 400, "VALIDATION");
  assert.equal((await repository.listEvents()).length, 0);

  const created = await request(port, "POST", "/api/events", {
    userId: "organizer-1",
    body: eventDetails(),
  });
  const event = created.body.event;
  const hidden = await request(port, "GET", "/api/events");
  assert.equal(hidden.body.events.length, 0);

  const noTierPublish = await request(port, "POST", "/api/events/" + event.id + "/publish", {
    userId: "organizer-1",
  });
  assertApiError(noTierPublish, 409, "INVALID_STATE");

  const foreignTier = await request(port, "POST", "/api/events/" + event.id + "/tiers", {
    userId: "organizer-2",
    body: { name: "General", priceKobo: 500000, capacity: 3 },
  });
  assertApiError(foreignTier, 403, "FORBIDDEN");

  const added = await request(port, "POST", "/api/events/" + event.id + "/tiers", {
    userId: "organizer-1",
    body: { name: "General", priceKobo: 500000, capacity: 3 },
  });
  const tier = added.body.tier;
  const published = await request(port, "POST", "/api/events/" + event.id + "/publish", {
    userId: "organizer-1",
  });
  assert.equal(published.body.event.status, "published");

  const badPrice = await request(port, "GET", "/api/events?maxPriceCents=500000.5");
  assertApiError(badPrice, 400, "VALIDATION");

  const unavailable = await request(port, "POST", "/api/bookings", {
    userId: "attendee-1",
    body: { eventId: event.id, tierId: tier.id, quantity: 0 },
  });
  assertApiError(unavailable, 400, "VALIDATION");

  const booking = await request(port, "POST", "/api/bookings", {
    userId: "attendee-1",
    body: { eventId: event.id, tierId: tier.id, quantity: 2 },
  });
  const reference = booking.body.booking.reference;

  const foreignCancel = await request(port, "POST", "/api/bookings/" + reference + "/cancel", {
    userId: "attendee-2",
  });
  assertApiError(foreignCancel, 403, "FORBIDDEN");

  const cancelled = await request(port, "POST", "/api/bookings/" + reference + "/cancel", {
    userId: "attendee-1",
  });
  assert.equal(cancelled.statusCode, 200);
  assert.equal(cancelled.body.booking.status, "cancelled");
  assert.equal((await repository.getTier(tier.id)).sold, 0);

  const payCancelled = await request(port, "POST", "/api/bookings/" + reference + "/pay", {
    userId: "attendee-1",
    body: { decline: false },
  });
  assertApiError(payCancelled, 409, "INVALID_TRANSITION");

  const unpublished = await request(port, "POST", "/api/events/" + event.id + "/unpublish", {
    userId: "organizer-1",
  });
  assert.equal(unpublished.body.event.status, "draft");
  assert.equal((await request(port, "GET", "/api/events")).body.events.length, 0);
});

test("API uses the standard JSON 404 shape for unknown routes", async (t) => {
  const port = await startApi(t, { repository: new MemoryRepository() });
  const response = await request(port, "GET", "/api/missing");
  assertApiError(response, 404, "NOT_FOUND");
});
