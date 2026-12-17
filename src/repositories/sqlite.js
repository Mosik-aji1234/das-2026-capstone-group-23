import { DomainError } from "../domain/errors.js";
import { openDatabase } from "../db/connection.js";

// Convert a database event row to the event shape expected by the domain rules.
function eventRecord(row, tierIds = []) {
  if (!row) return null;
  return {
    id: row.id,
    organizerId: row.organizer_id,
    title: row.title,
    city: row.city,
    venue: row.venue,
    date: row.date,
    status: row.status,
    tierIds,
  };
}

// Convert a database tier row to the domain tier shape.
function tierRecord(row) {
  if (!row) return null;
  return {
    id: row.id,
    eventId: row.event_id,
    name: row.name,
    priceKobo: row.price_kobo,
    capacity: row.capacity,
    sold: row.sold,
  };
}

// Convert a database booking row to the domain booking shape.
function bookingRecord(row) {
  if (!row) return null;
  return {
    id: row.id,
    reference: row.reference,
    eventId: row.event_id,
    tierId: row.tier_id,
    userId: row.user_id,
    attendeeName: row.attendee_name,
    quantity: row.quantity,
    totalKobo: row.total_kobo,
    status: row.status,
    createdAt: row.created_at,
    ...(row.paid_at ? { paidAt: row.paid_at } : {}),
    paymentAttempts: row.payment_attempts ?? 0,
    ...(row.expired_at ? { expiredAt: row.expired_at } : {}),
    refundKobo: row.refund_kobo ?? 0,
    ...(row.checked_in_at ? { checkedInAt: row.checked_in_at } : {}),
    ...(row.payment_transaction_id
      ? { paymentTransactionId: row.payment_transaction_id }
      : {}),
  };
}

// Convert a database account row for internal authentication checks.
function accountRecord(row) {
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    passwordHash: row.password_hash,
    role: row.role,
  };
}

// A SQLite-backed repository implementing the same read and save operations as memory.js.
export class SqliteRepository {
  constructor(databasePath) {
    this.database = openDatabase(databasePath);
  }

  // Create a row for legacy fixtures and seed data when it does not exist yet.
  async ensureUser(id) {
    this.database.prepare("INSERT OR IGNORE INTO users (id) VALUES (?)").run(id);
    return id;
  }

  // Save a new account; email uniqueness is enforced by SQLite as well as the service.
  async createUser(user) {
    try {
      this.database.prepare(`
        INSERT INTO users (id, email, password_hash, role) VALUES (?, ?, ?, ?)
      `).run(user.id, user.email, user.passwordHash, user.role);
    } catch (error) {
      if (await this.getUserByEmail(user.email)) {
        throw new DomainError("EMAIL_TAKEN", "An account with this email already exists.");
      }
      throw error;
    }
    return this.getUserById(user.id);
  }

  // Find an account by its normalized email address.
  async getUserByEmail(email) {
    return accountRecord(this.database.prepare("SELECT * FROM users WHERE email = ?").get(email));
  }

  // Find an account by id for bearer-token role checks.
  async getUserById(id) {
    return accountRecord(this.database.prepare("SELECT * FROM users WHERE id = ?").get(id));
  }

  // Find an event by id and include its tier id list.
  async getEvent(id) {
    const row = this.database.prepare("SELECT * FROM events WHERE id = ?").get(id);
    if (!row) return null;
    const tiers = this.database.prepare("SELECT id FROM ticket_tiers WHERE event_id = ?").all(id);
    return eventRecord(row, tiers.map((tier) => tier.id));
  }

  // Return all event records for domain searches and snapshots.
  async listEvents() {
    const rows = this.database.prepare("SELECT * FROM events ORDER BY rowid").all();
    const tiers = this.database.prepare("SELECT id, event_id FROM ticket_tiers ORDER BY rowid").all();
    const idsByEvent = new Map();
    for (const tier of tiers) {
      if (!idsByEvent.has(tier.event_id)) idsByEvent.set(tier.event_id, []);
      idsByEvent.get(tier.event_id).push(tier.id);
    }
    return rows.map((row) => eventRecord(row, idsByEvent.get(row.id) ?? []));
  }

  // Insert or update an event using placeholders for every value.
  async saveEvent(event) {
    if (typeof event.organizerId !== "string") {
      throw new DomainError("VALIDATION", "A saved event needs an organizer id.");
    }
    await this.ensureUser(event.organizerId);
    this.database.prepare(`
      INSERT INTO events (id, organizer_id, title, city, venue, date, status)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        organizer_id = excluded.organizer_id, title = excluded.title,
        city = excluded.city, venue = excluded.venue,
        date = excluded.date, status = excluded.status
    `).run(event.id, event.organizerId, event.title, event.city, event.venue, event.date, event.status);
    return this.getEvent(event.id);
  }

  // Find a ticket tier by id.
  async getTier(id) {
    return tierRecord(this.database.prepare("SELECT * FROM ticket_tiers WHERE id = ?").get(id));
  }

  // Return all ticket tiers.
  async listTiers() {
    return this.database.prepare("SELECT * FROM ticket_tiers ORDER BY rowid")
      .all().map(tierRecord);
  }

  // Insert or update a tier with its whole-kobo price and inventory values.
  async saveTier(tier) {
    this.database.prepare(`
      INSERT INTO ticket_tiers (id, event_id, name, price_kobo, capacity, sold)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        event_id = excluded.event_id, name = excluded.name,
        price_kobo = excluded.price_kobo, capacity = excluded.capacity,
        sold = excluded.sold
    `).run(tier.id, tier.eventId, tier.name, tier.priceKobo, tier.capacity, tier.sold);
    return this.getTier(tier.id);
  }

  // Find a booking by its id.
  async getBooking(id) {
    return bookingRecord(this.database.prepare("SELECT * FROM bookings WHERE id = ?").get(id));
  }

  // Find a booking by its public reference.
  async getBookingByReference(reference) {
    return bookingRecord(
      this.database.prepare("SELECT * FROM bookings WHERE reference = ?").get(reference),
    );
  }

  // Admit exactly one concurrent scan with a single atomic conditional update.
  async checkInBooking(reference, eventId, checkedInAt) {
    const result = this.database.prepare(`
      UPDATE bookings SET status = 'checked_in', checked_in_at = ?
      WHERE reference = ? AND event_id = ? AND status = 'paid' AND checked_in_at IS NULL
    `).run(checkedInAt, reference, eventId);
    return result.changes;
  }

  // Return all persisted bookings.
  async listBookings() {
    return this.database.prepare("SELECT * FROM bookings ORDER BY rowid")
      .all().map(bookingRecord);
  }

  // Insert or update a booking while preserving its unique public reference.
  async saveBooking(booking) {
    this.database.prepare(`
      INSERT INTO bookings (
        id, reference, event_id, tier_id, user_id, attendee_name,
        quantity, total_kobo, status, payment_transaction_id, paid_at, payment_attempts, created_at, expired_at, refund_kobo, checked_in_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        reference = excluded.reference, event_id = excluded.event_id,
        tier_id = excluded.tier_id, user_id = excluded.user_id,
        attendee_name = excluded.attendee_name, quantity = excluded.quantity,
        total_kobo = excluded.total_kobo, status = excluded.status,
        payment_transaction_id = excluded.payment_transaction_id,
        paid_at = excluded.paid_at,
        payment_attempts = excluded.payment_attempts,
        created_at = excluded.created_at, expired_at = excluded.expired_at,
        refund_kobo = excluded.refund_kobo, checked_in_at = excluded.checked_in_at
    `).run(
      booking.id, booking.reference, booking.eventId, booking.tierId, booking.userId,
      booking.attendeeName, booking.quantity, booking.totalKobo, booking.status,
      booking.paymentTransactionId ?? null, booking.paidAt ?? null, booking.paymentAttempts ?? 0,
      booking.createdAt ?? new Date().toISOString(),
      booking.expiredAt ?? null, booking.refundKobo ?? 0, booking.checkedInAt ?? null,
    );
    return this.getBooking(booking.id);
  }

  // Atomically reserve seats and create their booking in one SQLite transaction.
  async reserveBooking(booking) {
    this.database.exec("BEGIN IMMEDIATE");
    try {
      const result = this.database.prepare(`
        UPDATE ticket_tiers
        SET sold = sold + ?
        WHERE id = ? AND sold + ? <= capacity
      `).run(booking.quantity, booking.tierId, booking.quantity);
      if (result.changes !== 1) {
        throw new DomainError("SOLD_OUT", "There are not enough seats left.");
      }

      this.database.prepare(`
        INSERT INTO bookings (
          id, reference, event_id, tier_id, user_id, attendee_name,
          quantity, total_kobo, status, payment_transaction_id, paid_at, payment_attempts, created_at, expired_at, refund_kobo, checked_in_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        booking.id, booking.reference, booking.eventId, booking.tierId, booking.userId,
        booking.attendeeName, booking.quantity, booking.totalKobo, booking.status, null, null, 0,
        booking.createdAt ?? new Date().toISOString(), booking.expiredAt ?? null, booking.refundKobo ?? 0,
        booking.checkedInAt ?? null,
      );
      this.database.exec("COMMIT");
      return this.getBooking(booking.id);
    } catch (error) {
      this.database.exec("ROLLBACK");
      throw error;
    }
  }

  // Release seats and cancel the booking together so partial updates cannot persist.
  async cancelReservedBooking(booking) {
    this.database.exec("BEGIN IMMEDIATE");
    try {
      const released = this.database.prepare(`
        UPDATE ticket_tiers SET sold = sold - ?
        WHERE id = ? AND sold >= ?
      `).run(booking.quantity, booking.tierId, booking.quantity);
      const cancelled = this.database.prepare(`
        UPDATE bookings SET status = 'cancelled'
        WHERE id = ? AND status = 'pending'
      `).run(booking.id);
      if (released.changes !== 1 || cancelled.changes !== 1) {
        throw new DomainError("CONFLICT", "The booking or its reserved seats changed.");
      }
      this.database.exec("COMMIT");
      return this.getBooking(booking.id);
    } catch (error) {
      this.database.exec("ROLLBACK");
      throw error;
    }
  }

  // Compare the old booking status before releasing inventory in one transaction.
  async cancelBookingAndRelease(id, { expectedStatus, status, refundKobo = 0, expiredAt = null }) {
    this.database.exec("BEGIN IMMEDIATE");
    try {
      const booking = this.database.prepare("SELECT * FROM bookings WHERE id = ?").get(id);
      if (!booking) throw new DomainError("NOT_FOUND", "Booking was not found.");
      const changed = this.database.prepare(`
        UPDATE bookings SET status = ?, refund_kobo = ?, expired_at = ?
        WHERE id = ? AND status = ?
      `).run(status, refundKobo, expiredAt, id, expectedStatus);
      const released = this.database.prepare(`
        UPDATE ticket_tiers SET sold = sold - ? WHERE id = ? AND sold >= ?
      `).run(booking.quantity, booking.tier_id, booking.quantity);
      if (changed.changes !== 1 || released.changes !== 1) {
        throw new DomainError("CONFLICT", "The booking or its reserved seats changed.");
      }
      this.database.exec("COMMIT");
      return { booking: await this.getBooking(id), tierId: booking.tier_id };
    } catch (error) {
      this.database.exec("ROLLBACK");
      throw error;
    }
  }

  // Add a unique attendee to a sold-out tier's waitlist.
  async joinWaitlistEntry(entry) {
    const tier = this.database.prepare("SELECT * FROM ticket_tiers WHERE id = ?").get(entry.tierId);
    if (!tier) throw new DomainError("NOT_FOUND", "Ticket tier was not found.");
    if (tier.sold < tier.capacity) throw new DomainError("NOT_SOLD_OUT", "This ticket tier still has seats.");
    const duplicate = this.database.prepare(`
      SELECT id FROM waitlist_entries WHERE tier_id = ? AND user_id = ? AND status IN ('waiting', 'offered')
    `).get(entry.tierId, entry.userId);
    if (duplicate) throw new DomainError("ALREADY_ON_WAITLIST", "You are already on this waitlist.");
    this.database.prepare(`
      INSERT INTO waitlist_entries (id, event_id, tier_id, user_id, quantity, status, created_at)
      VALUES (?, ?, ?, ?, 1, 'waiting', ?)
    `).run(entry.id, entry.eventId, entry.tierId, entry.userId, entry.createdAt);
    return entry;
  }

  // Hold one available seat for the earliest person still waiting.
  async offerNextWaitlistEntry(tierId, offeredAt, expiresAt) {
    this.database.exec("BEGIN IMMEDIATE");
    try {
      const next = this.database.prepare(`
        SELECT * FROM waitlist_entries WHERE tier_id = ? AND status = 'waiting'
        ORDER BY created_at, rowid LIMIT 1
      `).get(tierId);
      if (!next) { this.database.exec("COMMIT"); return null; }
      const reserved = this.database.prepare(`
        UPDATE ticket_tiers SET sold = sold + 1 WHERE id = ? AND sold < capacity
      `).run(tierId);
      if (reserved.changes !== 1) { this.database.exec("COMMIT"); return null; }
      const changed = this.database.prepare(`
        UPDATE waitlist_entries SET status = 'offered', offered_at = ?, expires_at = ?
        WHERE id = ? AND status = 'waiting'
      `).run(offeredAt, expiresAt, next.id);
      if (changed.changes !== 1) throw new DomainError("CONFLICT", "Waitlist entry changed before an offer.");
      this.database.exec("COMMIT");
      return { ...next, status: "offered", offeredAt, expiresAt, eventId: next.event_id, tierId: next.tier_id, userId: next.user_id };
    } catch (error) {
      this.database.exec("ROLLBACK");
      throw error;
    }
  }

  // Release expired offer holds once and report which tiers can offer again.
  async expireWaitlistOffers(now) {
    this.database.exec("BEGIN IMMEDIATE");
    try {
      const rows = this.database.prepare(`
        SELECT * FROM waitlist_entries WHERE status = 'offered' AND expires_at <= ?
      `).all(now);
      const tiers = [];
      for (const row of rows) {
        const changed = this.database.prepare(`
          UPDATE waitlist_entries SET status = 'expired' WHERE id = ? AND status = 'offered'
        `).run(row.id);
        if (changed.changes !== 1) continue;
        const released = this.database.prepare(`
          UPDATE ticket_tiers SET sold = sold - 1 WHERE id = ? AND sold >= 1
        `).run(row.tier_id);
        if (released.changes !== 1) throw new DomainError("CONFLICT", "An expired offer seat could not be released.");
        tiers.push(row.tier_id);
      }
      this.database.exec("COMMIT");
      return tiers;
    } catch (error) {
      this.database.exec("ROLLBACK");
      throw error;
    }
  }

  // List live offers for one attendee with their ticket labels.
  async listWaitlistOffers(userId) {
    return this.database.prepare(`
      SELECT w.*, e.title AS event_title, t.name AS tier_name
      FROM waitlist_entries w JOIN events e ON e.id = w.event_id
      JOIN ticket_tiers t ON t.id = w.tier_id
      WHERE w.user_id = ? AND w.status = 'offered' ORDER BY w.offered_at
    `).all(userId).map((row) => ({
      id: row.id, eventId: row.event_id, eventTitle: row.event_title,
      tierId: row.tier_id, tierName: row.tier_name, userId: row.user_id,
      status: row.status, offeredAt: row.offered_at, expiresAt: row.expires_at,
    }));
  }

  // Find a waitlist entry for its owner, including an offer that has expired.
  async getWaitlistEntry(id, userId) {
    const row = this.database.prepare(`
      SELECT * FROM waitlist_entries WHERE id = ? AND user_id = ?
    `).get(id, userId);
    return row ? {
      id: row.id, eventId: row.event_id, tierId: row.tier_id, userId: row.user_id,
      status: row.status, offeredAt: row.offered_at, expiresAt: row.expires_at,
    } : null;
  }

  // Turn a live held seat into a pending booking for the attendee who got the offer.
  async acceptWaitlistOffer(id, userId, now, booking) {
    this.database.exec("BEGIN IMMEDIATE");
    let expired = false;
    try {
      const entry = this.database.prepare("SELECT * FROM waitlist_entries WHERE id = ? AND user_id = ?").get(id, userId);
      if (!entry) throw new DomainError("NOT_FOUND", "Waitlist offer was not found.");
      if (entry.status !== "offered" || entry.expires_at <= now) {
        if (entry.status === "offered") {
          this.database.prepare("UPDATE waitlist_entries SET status = 'expired' WHERE id = ? AND status = 'offered'").run(id);
          this.database.prepare("UPDATE ticket_tiers SET sold = sold - 1 WHERE id = ? AND sold >= 1").run(entry.tier_id);
        }
        expired = true;
        this.database.exec("COMMIT");
      } else {
        const accepted = this.database.prepare(`
          UPDATE waitlist_entries SET status = 'accepted' WHERE id = ? AND status = 'offered' AND expires_at > ?
        `).run(id, now);
        if (accepted.changes !== 1) throw new DomainError("OFFER_EXPIRED", "This waitlist offer has expired.");
        this.database.prepare(`
          INSERT INTO bookings (id, reference, event_id, tier_id, user_id, attendee_name,
            quantity, total_kobo, status, payment_transaction_id, created_at)
          VALUES (?, ?, ?, ?, ?, ?, 1, ?, 'pending', NULL, ?)
        `).run(booking.id, booking.reference, entry.event_id, entry.tier_id, userId,
          booking.attendeeName, booking.totalKobo, booking.createdAt);
        this.database.exec("COMMIT");
      }
      if (!expired) return { booking: await this.getBooking(booking.id), tierId: entry.tier_id };
    } catch (error) {
      this.database.exec("ROLLBACK");
      throw error;
    }
    throw new DomainError("OFFER_EXPIRED", "This waitlist offer has expired.");
  }

  // Expire old pending bookings and release their seats in one compare-and-set transaction.
  async expirePendingBookings(cutoff, expiredAt) {
    this.database.exec("BEGIN IMMEDIATE");
    try {
      const rows = this.database.prepare(`
        SELECT * FROM bookings WHERE status = 'pending' AND created_at <= ?
      `).all(cutoff);
      const expired = [];
      for (const booking of rows) {
        const changed = this.database.prepare(`
          UPDATE bookings SET status = 'cancelled', expired_at = ? WHERE id = ? AND status = 'pending'
        `).run(expiredAt, booking.id);
        if (changed.changes !== 1) continue;
        const released = this.database.prepare(`
          UPDATE ticket_tiers SET sold = sold - ? WHERE id = ? AND sold >= ?
        `).run(booking.quantity, booking.tier_id, booking.quantity);
        if (released.changes !== 1) throw new DomainError("CONFLICT", "An expired booking seat could not be released.");
        expired.push({ booking: await this.getBooking(booking.id), tierId: booking.tier_id });
      }
      this.database.exec("COMMIT");
      return expired;
    } catch (error) {
      this.database.exec("ROLLBACK");
      throw error;
    }
  }

  // Return a consistent view of records needed to rebuild the in-memory domain model.
  async getSnapshot() {
    const [events, tiers, bookings] = await Promise.all([
      this.listEvents(), this.listTiers(), this.listBookings(),
    ]);
    return { events, tiers, bookings };
  }

  // Close the database connection when the server or script is finished.
  close() {
    this.database.close();
  }
}
