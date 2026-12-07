import test from "node:test";
import assert from "node:assert/strict";
import { calculateRefund } from "../src/domain/refundPolicy.js";
import { DomainError } from "../src/domain/errors.js";
import { MemoryRepository } from "../src/repositories/memory.js";
import { SqliteRepository } from "../src/repositories/sqlite.js";
import { cancelBooking, payBooking } from "../src/services/bookingService.js";
import { runMaintenance } from "../src/jobs/maintenance.js";
import { acceptWaitlistOffer, joinWaitlist } from "../src/services/waitlistService.js";

const DAY = 24 * 60 * 60 * 1000;

// Create a clock whose current time can be moved without waiting in real time.
function controlledClock(initialTime) {
  let currentTime = new Date(initialTime);
  return {
    now: () => new Date(currentTime),
    advance: (milliseconds) => { currentTime = new Date(currentTime.getTime() + milliseconds); },
  };
}

// Build an in-memory published event with one ticket and one existing reservation.
async function fixture({ startOffset = 30 * DAY, bookingStatus = "pending", createdOffset = 0 } = {}) {
  const repository = new MemoryRepository();
  const clock = controlledClock("2030-01-01T12:00:00.000Z");
  const users = ["buyer", "first", "second"].map((id) => ({
    id, email: id + "@example.test", passwordHash: "test-hash", role: "attendee",
  }));
  for (const user of users) await repository.createUser(user);
  await repository.saveEvent({
    id: "event-1", organizerId: "organizer", title: "Test event", city: "Lagos",
    venue: "Hall", date: new Date(clock.now().getTime() + startOffset).toISOString(),
    status: "published", tierIds: ["tier-1"],
  });
  await repository.saveTier({
    id: "tier-1", eventId: "event-1", name: "General", priceKobo: 101,
    capacity: 1, sold: 1,
  });
  const booking = {
    id: "booking-1", reference: "REF-1", eventId: "event-1", tierId: "tier-1",
    userId: "buyer", attendeeName: "Buyer", quantity: 1, totalKobo: 101,
    status: bookingStatus, paymentTransactionId: "txn-1",
    createdAt: new Date(clock.now().getTime() - createdOffset).toISOString(),
  };
  await repository.saveBooking(booking);
  return { repository, clock, booking, users };
}

// Match an expected domain error code while keeping test assertions readable.
function hasCode(code) {
  return (error) => error instanceof DomainError && error.code === code;
}

test("S09 refund policy covers both sides of each exact boundary using whole kobo", () => {
  const now = new Date("2030-01-01T12:00:00.000Z");
  const expected = [
    [7 * DAY, 101],
    [7 * DAY - 60 * 60 * 1000, 50],
    [2 * DAY, 50],
    [2 * DAY - 60 * 60 * 1000, 0],
  ];
  for (const [remaining, amount] of expected) {
    assert.equal(calculateRefund({ amountKobo: 101, startsAt: new Date(now.getTime() + remaining), now }), amount);
  }
  assert.throws(() => calculateRefund({ amountKobo: 101, startsAt: now, now }), hasCode("EVENT_STARTED"));
});

test("S09 paid cancellation refunds and releases seats once; a second cancel is rejected", async () => {
  const { repository, clock, booking } = await fixture({ bookingStatus: "paid" });
  let refundCalls = 0;
  const gateway = { async refund({ amountKobo }) { refundCalls += 1; return { status: "succeeded", amountKobo }; } };
  const first = await cancelBooking(repository, gateway, "buyer", booking.reference, clock);
  assert.equal(first.status, "refunded");
  assert.equal(first.refundKobo, 101);
  assert.equal((await repository.getTier("tier-1")).sold, 0);
  await assert.rejects(cancelBooking(repository, gateway, "buyer", booking.reference, clock), hasCode("CONFLICT"));
  assert.equal((await repository.getTier("tier-1")).sold, 0);
  assert.equal(refundCalls, 1);
});

test("S11 and S12 preserve waitlist order and pass an expired offer to the next attendee", async () => {
  const { repository, clock, booking, users } = await fixture();
  const tier = await repository.getTier("tier-1");
  tier.sold = 0;
  await repository.saveTier(tier);
  await assert.rejects(
    joinWaitlist(repository, users[0], { eventId: "event-1", tierId: "tier-1" }, clock),
    hasCode("NOT_SOLD_OUT"),
  );
  tier.sold = 1;
  await repository.saveTier(tier);
  await joinWaitlist(repository, users[1], { eventId: "event-1", tierId: "tier-1" }, clock);
  await joinWaitlist(repository, users[2], { eventId: "event-1", tierId: "tier-1" }, clock);
  await assert.rejects(
    joinWaitlist(repository, users[1], { eventId: "event-1", tierId: "tier-1" }, clock),
    hasCode("ALREADY_ON_WAITLIST"),
  );
  await cancelBooking(repository, {}, "buyer", booking.reference, clock);
  const [firstOffer] = await repository.listWaitlistOffers("first");
  assert.ok(firstOffer);
  assert.equal((await repository.listWaitlistOffers("second")).length, 0);
  assert.equal((await repository.getTier("tier-1")).sold, 1, "the offer holds the freed seat");

  clock.advance(5 * 60 * 1000);
  const result = await runMaintenance(repository, clock);
  assert.equal(result.expiredOffers, 1);
  assert.deepEqual(result.newOffers.map((offer) => offer.userId), ["second"]);
  await assert.rejects(acceptWaitlistOffer(repository, users[1], firstOffer.id, clock), hasCode("OFFER_EXPIRED"));
  const [secondOffer] = await repository.listWaitlistOffers("second");
  const accepted = await acceptWaitlistOffer(repository, users[2], secondOffer.id, clock);
  assert.equal(accepted.status, "pending");
  assert.equal(accepted.totalKobo, 101);
  assert.equal((await repository.getTier("tier-1")).sold, 1);
});

test("S10 maintenance expires an unpaid hold and payment returns BOOKING_EXPIRED", async () => {
  const { repository, clock, booking } = await fixture({ createdOffset: 11 * 60 * 1000 });
  const result = await runMaintenance(repository, clock);
  assert.equal(result.expiredBookings, 1);
  assert.equal((await repository.getBookingByReference(booking.reference)).status, "cancelled");
  assert.equal((await repository.getTier("tier-1")).sold, 0);
  let chargeCalls = 0;
  await assert.rejects(payBooking(repository, {
    async charge() { chargeCalls += 1; return { status: "succeeded", transactionId: "txn" }; },
  }, "buyer", booking.reference), hasCode("BOOKING_EXPIRED"));
  assert.equal(chargeCalls, 0);
  assert.equal((await runMaintenance(repository, clock)).expiredBookings, 0);
});

test("SQLite Build 8 schema atomically compare-and-sets cancellation and inventory", async () => {
  const repository = new SqliteRepository(":memory:");
  try {
    await repository.createUser({ id: "buyer", email: "buyer@example.test", passwordHash: "hash", role: "attendee" });
    await repository.createUser({ id: "first", email: "first@example.test", passwordHash: "hash", role: "attendee" });
    await repository.createUser({ id: "second", email: "second@example.test", passwordHash: "hash", role: "attendee" });
    await repository.saveEvent({
      id: "event-1", organizerId: "buyer", title: "Test", city: "Lagos", venue: "Hall",
      date: "2030-01-30T12:00:00.000Z", status: "published", tierIds: ["tier-1"],
    });
    await repository.saveTier({ id: "tier-1", eventId: "event-1", name: "General", priceKobo: 500, capacity: 1, sold: 1 });
    await repository.saveBooking({
      id: "booking-1", reference: "REF-1", eventId: "event-1", tierId: "tier-1", userId: "buyer",
      attendeeName: "Buyer", quantity: 1, totalKobo: 500, status: "pending", createdAt: "2030-01-01T11:00:00.000Z",
    });
    await repository.joinWaitlistEntry({
      id: "entry-first", eventId: "event-1", tierId: "tier-1", userId: "first",
      createdAt: "2030-01-01T10:00:00.000Z",
    });
    await repository.joinWaitlistEntry({
      id: "entry-second", eventId: "event-1", tierId: "tier-1", userId: "second",
      createdAt: "2030-01-01T10:01:00.000Z",
    });
    const cancelled = await repository.cancelBookingAndRelease("booking-1", { expectedStatus: "pending", status: "cancelled" });
    assert.equal(cancelled.booking.status, "cancelled");
    await assert.rejects(
      repository.cancelBookingAndRelease("booking-1", { expectedStatus: "pending", status: "cancelled" }),
      hasCode("CONFLICT"),
    );
    assert.equal((await repository.getTier("tier-1")).sold, 0);
    const firstOffer = await repository.offerNextWaitlistEntry(
      "tier-1", "2030-01-01T12:00:00.000Z", "2030-01-01T12:05:00.000Z",
    );
    assert.equal(firstOffer.userId, "first");
    assert.equal((await repository.getTier("tier-1")).sold, 1);
    assert.deepEqual(await repository.expireWaitlistOffers("2030-01-01T12:05:00.000Z"), ["tier-1"]);
    const secondOffer = await repository.offerNextWaitlistEntry(
      "tier-1", "2030-01-01T12:05:00.000Z", "2030-01-01T12:10:00.000Z",
    );
    assert.equal(secondOffer.userId, "second");
    await assert.rejects(repository.acceptWaitlistOffer("entry-first", "first", "2030-01-01T12:05:00.000Z", {}), hasCode("OFFER_EXPIRED"));
    const accepted = await repository.acceptWaitlistOffer("entry-second", "second", "2030-01-01T12:06:00.000Z", {
      id: "waitlist-booking", reference: "REF-WAITLIST", attendeeName: "second@example.test",
      totalKobo: 500, createdAt: "2030-01-01T12:06:00.000Z",
    });
    assert.equal(accepted.booking.status, "pending");
    assert.equal((await repository.getTier("tier-1")).sold, 1);
  } finally {
    repository.close();
  }
});
