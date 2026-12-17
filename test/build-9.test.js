import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { DomainError } from "../src/domain/errors.js";
import { SqliteRepository } from "../src/repositories/sqlite.js";
import { createApplication } from "../src/server.js";
import { signToken } from "../src/lib/token.js";
import { signTicketToken, verifyTicketToken } from "../src/lib/ticketToken.js";
import { createRateLimiter } from "../src/lib/rateLimit.js";
import { renderQrCode } from "../public/js/qr.js";

const AUTH_SECRET = "build-9-test-auth-secret-which-is-long-enough";
const TICKET_SECRET = "build-9-test-ticket-secret-which-is-long-enough";
const REFERENCE = "ET-ABCDEFGH";

// Send a JSON request to the test server and return its status, body, and headers.
function request(port, method, path, { body, token } = {}) {
  return new Promise((resolve, reject) => {
    const headers = {};
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (token) headers.Authorization = "Bearer " + token;
    const outgoing = http.request({ hostname: "127.0.0.1", port, method, path, headers }, (response) => {
      const chunks = [];
      response.on("data", (chunk) => chunks.push(chunk));
      response.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf8");
        resolve({ status: response.statusCode, body: text ? JSON.parse(text) : null, headers: response.headers });
      });
    });
    outgoing.on("error", reject);
    if (body !== undefined) outgoing.write(JSON.stringify(body));
    outgoing.end();
  });
}

// Open a SQLite-backed API with staff, attendee, event, and paid-ticket records.
async function setupCheckinApi(t, clock) {
  const repository = new SqliteRepository(":memory:");
  await repository.createUser({ id: "staff-one", email: "staff-one@example.test", passwordHash: "hash", role: "staff" });
  await repository.createUser({ id: "staff-two", email: "staff-two@example.test", passwordHash: "hash", role: "staff" });
  await repository.createUser({ id: "attendee", email: "attendee@example.test", passwordHash: "hash", role: "attendee" });
  await repository.createUser({ id: "organizer", email: "organizer@example.test", passwordHash: "hash", role: "organizer" });
  await repository.saveEvent({
    id: "event-one", organizerId: "organizer", title: "Entry Test", city: "Lagos",
    venue: "Hall", date: "2030-06-01", status: "published", tierIds: ["tier-one"],
  });
  await repository.saveEvent({
    id: "event-two", organizerId: "organizer", title: "Other Event", city: "Abuja",
    venue: "Pavilion", date: "2030-06-02", status: "published", tierIds: [],
  });
  await repository.saveTier({
    id: "tier-one", eventId: "event-one", name: "General", priceKobo: 50000,
    capacity: 1, sold: 1,
  });
  await repository.saveBooking({
    id: "booking-one", reference: REFERENCE, eventId: "event-one", tierId: "tier-one",
    userId: "attendee", attendeeName: "Attendee", quantity: 1, totalKobo: 50000,
    status: "paid", paymentTransactionId: "transaction-one", createdAt: "2030-01-01T00:00:00.000Z",
    paidAt: "2030-01-02T00:00:00.000Z",
    paymentAttempts: 1,
  });

  const server = createApplication({ repository, tokenSecret: AUTH_SECRET, ticketTokenSecret: TICKET_SECRET, clock });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  return {
    repository,
    port: server.address().port,
    staffOne: signToken({ id: "staff-one", role: "staff" }, AUTH_SECRET),
    staffTwo: signToken({ id: "staff-two", role: "staff" }, AUTH_SECRET),
    attendee: signToken({ id: "attendee", role: "attendee" }, AUTH_SECRET),
  };
}

test("paid bookings expose a signed QR payload with no personal data", async (t) => {
  const { port, attendee } = await setupCheckinApi(t);
  const response = await request(port, "GET", "/api/bookings", { token: attendee });
  assert.equal(response.body.bookings[0].paidAt, "2030-01-02T00:00:00.000Z");
  assert.equal(response.body.bookings[0].paymentAttempts, 1);
  assert.equal(response.body.bookings[0].eventDate, "2030-06-01");
  const code = response.body.bookings[0].ticketCode;
  assert.ok(code.length < 78, "ticket codes fit the bundled QR encoder");
  assert.deepEqual(verifyTicketToken(code, TICKET_SECRET), {
    reference: REFERENCE,
    issuedAt: verifyTicketToken(code, TICKET_SECRET).issuedAt,
  });
  assert.equal(code.includes("attendee@example.test"), false);
  assert.equal(code.includes("Attendee"), false);
});

test("the bundled QR encoder renders ticket tokens and rejects text beyond its safe size", () => {
  class TestCanvas {
    constructor() {
      this.rectangles = [];
      this.context = { fillRect: (...rectangle) => this.rectangles.push(rectangle) };
    }
    setAttribute() {}
    getContext() { return this.context; }
  }
  const previousCanvas = globalThis.HTMLCanvasElement;
  globalThis.HTMLCanvasElement = TestCanvas;
  try {
    const canvas = new TestCanvas();
    renderQrCode(canvas, signTicketToken(REFERENCE, TICKET_SECRET));
    assert.equal(canvas.width, 246);
    assert.equal(canvas.height, 246);
    assert.ok(canvas.rectangles.length > 200, "the code paints a visible module grid");
    assert.throws(() => renderQrCode(canvas, "x".repeat(79)), RangeError);
  } finally {
    globalThis.HTMLCanvasElement = previousCanvas;
  }
});

test("staff check-in rejects forged, wrong-event, cancelled, and wrong-role scans", async (t) => {
  const { port, repository, staffOne, attendee } = await setupCheckinApi(t);
  const code = signTicketToken(REFERENCE, TICKET_SECRET);
  const signatureSeparator = code.lastIndexOf(".");
  const signatureFirst = code[signatureSeparator + 1];
  const changedSignatureFirst = signatureFirst === "A" ? "B" : "A";
  const changedCode = code.slice(0, signatureSeparator + 1)
    + changedSignatureFirst
    + code.slice(signatureSeparator + 2);
  assert.notEqual(changedCode, code, "the forgery fixture must change the signed payload");

  const forged = await request(port, "POST", "/api/checkin", {
    token: staffOne, body: { eventId: "event-one", code: changedCode },
  });
  assert.equal(forged.status, 400);
  assert.equal(forged.body.error.code, "INVALID");

  const wrongEvent = await request(port, "POST", "/api/checkin", {
    token: staffOne, body: { eventId: "event-two", code },
  });
  assert.equal(wrongEvent.status, 409);
  assert.equal(wrongEvent.body.error.code, "WRONG_EVENT");

  const wrongRole = await request(port, "POST", "/api/checkin", {
    token: attendee, body: { eventId: "event-one", code },
  });
  assert.equal(wrongRole.status, 403);
  assert.equal(wrongRole.body.error.code, "FORBIDDEN");

  await repository.saveBooking({
    ...(await repository.getBookingByReference(REFERENCE)), status: "cancelled",
  });
  const cancelled = await request(port, "POST", "/api/checkin", {
    token: staffOne, body: { eventId: "event-one", code },
  });
  assert.equal(cancelled.status, 400);
  assert.equal(cancelled.body.error.code, "INVALID");
  assert.equal(forged.headers["content-security-policy"].includes("script-src 'self'"), true);
  assert.equal(forged.headers["x-content-type-options"], "nosniff");
  assert.equal(forged.headers["referrer-policy"], "strict-origin-when-cross-origin");
});

test("past published events are expired and paid tickets cannot be cancelled for a refund", async (t) => {
  const clock = { now: () => new Date("2031-06-02T12:00:00.000Z") };
  const { port, attendee } = await setupCheckinApi(t, clock);

  const events = await request(port, "GET", "/api/events");
  const expired = events.body.events.find((event) => event.id === "event-one");
  assert.equal(expired.status, "expired");

  const booking = await request(port, "POST", "/api/bookings", {
    token: attendee,
    body: { eventId: "event-one", tierId: "tier-one", quantity: 1 },
  });
  assert.equal(booking.status, 400);
  assert.equal(booking.body.error.code, "EVENT_EXPIRED");

  const refund = await request(port, "GET", "/api/bookings/" + REFERENCE + "/refund", {
    token: attendee,
  });
  assert.equal(refund.status, 200);
  assert.equal(refund.body.status, "no_show");
  assert.equal(refund.body.refundKobo, 0);

  const cancellation = await request(port, "POST", "/api/bookings/" + REFERENCE + "/cancel", {
    token: attendee,
  });
  assert.equal(cancellation.status, 400);
  assert.equal(cancellation.body.error.code, "EVENT_EXPIRED");
});

test("two simultaneous SQLite scans admit one staff member and report the duplicate time", async (t) => {
  const { port, staffOne, staffTwo } = await setupCheckinApi(t);
  const code = signTicketToken(REFERENCE, TICKET_SECRET);
  const requests = await Promise.all([
    request(port, "POST", "/api/checkin", { token: staffOne, body: { eventId: "event-one", code } }),
    request(port, "POST", "/api/checkin", { token: staffTwo, body: { eventId: "event-one", code } }),
  ]);
  assert.deepEqual(requests.map((response) => response.status).sort(), [200, 409]);
  const duplicate = requests.find((response) => response.status === 409);
  assert.equal(duplicate.body.error.code, "DUPLICATE_SCAN");
  assert.ok(duplicate.body.error.checkedInAt);
});

test("rate limits count attempts by IP and reset after the fixed window", () => {
  let currentTime = 1000;
  const limit = createRateLimiter({ limit: 2, windowMs: 500, now: () => currentTime });
  const requestFromIp = { socket: { remoteAddress: "127.0.0.1" } };
  limit(requestFromIp);
  limit(requestFromIp);
  assert.throws(() => limit(requestFromIp), (error) => error instanceof DomainError && error.code === "RATE_LIMITED");
  currentTime += 500;
  assert.doesNotThrow(() => limit(requestFromIp));
});

test("the login endpoint blocks repeated attempts from one IP", async (t) => {
  const { port } = await setupCheckinApi(t);
  let response;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    response = await request(port, "POST", "/api/auth/login", {
      body: { email: "unknown@example.test", password: "wrong-password" },
    });
    assert.equal(response.status, 401);
    assert.equal(response.body.error.code, "INVALID_CREDENTIALS");
  }
  response = await request(port, "POST", "/api/auth/login", {
    body: { email: "unknown@example.test", password: "wrong-password" },
  });
  assert.equal(response.status, 429);
  assert.equal(response.body.error.code, "RATE_LIMITED");
});

test("the check-in endpoint blocks too many scans from one IP", async (t) => {
  const { port, staffOne } = await setupCheckinApi(t);
  let response;
  for (let attempt = 0; attempt < 60; attempt += 1) {
    response = await request(port, "POST", "/api/checkin", {
      token: staffOne, body: { eventId: "event-one", code: "not-a-ticket" },
    });
    assert.equal(response.status, 400);
  }
  response = await request(port, "POST", "/api/checkin", {
    token: staffOne, body: { eventId: "event-one", code: "not-a-ticket" },
  });
  assert.equal(response.status, 429);
  assert.equal(response.body.error.code, "RATE_LIMITED");
});
