import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SqliteRepository } from "../src/repositories/sqlite.js";
import { createApplication } from "../src/server.js";
import { addTier, createEvent, publishEvent } from "../src/services/eventService.js";
import { createBooking } from "../src/services/bookingService.js";

// Create a published event with only one seat to contend for.
async function createLastSeat(repository) {
  const event = await createEvent(repository, "organizer-test", {
    title: "Concurrency Test",
    city: "Lagos",
    venue: "Test Venue",
    date: "2099-06-01",
  });
  const tier = await addTier(repository, "organizer-test", event.id, {
    name: "Last seat",
    priceKobo: 50000,
    capacity: 1,
  });
  await publishEvent(repository, "organizer-test", event.id);
  return { event, tier };
}

// Start fifty attendee booking operations without waiting between them.
function attemptFiftyBookings(repository, event, tier) {
  return Promise.allSettled(Array.from({ length: 50 }, (_, index) =>
    createBooking(repository, "attendee-" + index, {
      eventId: event.id,
      tierId: tier.id,
      attendeeName: "Attendee " + index,
      quantity: 1,
    }),
  ));
}

test("SQLite reservation allows one of fifty attendees to buy the last ticket", async () => {
  const folder = mkdtempSync(join(tmpdir(), "ticketing-build5-"));
  const databasePath = join(folder, "test.sqlite");
  let repository = new SqliteRepository(databasePath);

  try {
    const { event, tier } = await createLastSeat(repository);
    const attempts = await attemptFiftyBookings(repository, event, tier);
    const succeeded = attempts.filter((attempt) => attempt.status === "fulfilled");
    const failed = attempts.filter((attempt) => attempt.status === "rejected");

    assert.equal(succeeded.length, 1);
    assert.equal(failed.length, 49);
    assert.ok(failed.every((attempt) => attempt.reason.code === "SOLD_OUT"));
    assert.equal((await repository.getTier(tier.id)).sold, 1);
    assert.equal((await repository.listBookings()).length, 1);

    repository.close();
    repository = new SqliteRepository(databasePath);
    assert.equal((await repository.getEvent(event.id)).title, "Concurrency Test");
    assert.equal((await repository.getTier(tier.id)).sold, 1);
    assert.equal((await repository.listBookings()).length, 1);
  } finally {
    repository.close();
    rmSync(folder, { recursive: true, force: true });
  }
});

// Open the real API on an unused local port.
async function startApi(repository) {
  const server = createApplication({
    repository,
    tokenSecret: "build-7-oversell-test-secret-at-least-32-bytes",
    ticketTokenSecret: "build-9-oversell-ticket-secret-at-least-32-bytes",
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  return { server, port: server.address().port };
}

// Close the server and wait for its SQLite connection to close as well.
async function stopApi(server) {
  await new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
}

test("SQLite event and tier data remain available after an API server restart", async () => {
  const folder = mkdtempSync(join(tmpdir(), "ticketing-restart-"));
  const databasePath = join(folder, "restart.sqlite");
  let server;

  try {
    const first = await startApi(new SqliteRepository(databasePath));
    server = first.server;
    const baseUrl = "http://127.0.0.1:" + first.port;
    const signupResponse = await fetch(baseUrl + "/api/auth/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "restart-organizer@example.test", password: "password-1234", role: "organizer" }),
    });
    assert.equal(signupResponse.status, 201);
    const signup = await signupResponse.json();
    const headers = {
      "Content-Type": "application/json",
      Authorization: "Bearer " + signup.token,
    };
    const createdResponse = await fetch(baseUrl + "/api/events", {
      method: "POST",
      headers,
      body: JSON.stringify({
        title: "Saved After Restart",
        city: "Lagos",
        venue: "Civic Centre",
        date: "2099-06-01",
      }),
    });
    const { event } = await createdResponse.json();
    const tierResponse = await fetch(baseUrl + "/api/events/" + event.id + "/tiers", {
      method: "POST",
      headers,
      body: JSON.stringify({ name: "General", priceKobo: 25000, capacity: 5 }),
    });
    assert.equal(tierResponse.status, 201);
    const published = await fetch(baseUrl + "/api/events/" + event.id + "/publish", {
      method: "POST",
      headers,
    });
    assert.equal(published.status, 200);
    await stopApi(server);
    server = undefined;

    const second = await startApi(new SqliteRepository(databasePath));
    server = second.server;
    const response = await fetch("http://127.0.0.1:" + second.port + "/api/events");
    const result = await response.json();
    assert.equal(response.status, 200);
    assert.equal(result.events.length, 1);
    assert.equal(result.events[0].id, event.id);
    assert.equal(result.events[0].tiers[0].available, 5);
  } finally {
    if (server?.listening) await stopApi(server);
    rmSync(folder, { recursive: true, force: true });
  }
});
