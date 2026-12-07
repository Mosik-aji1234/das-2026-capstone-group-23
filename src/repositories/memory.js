import { DomainError } from "../domain/errors.js";

// Store plain records in memory and return copies so callers cannot edit storage by accident.
function copy(record) {
  return structuredClone(record);
}

// An asynchronous in-memory repository with the same shape a later database can implement.
export class MemoryRepository {
  #events = new Map();
  #tiers = new Map();
  #bookings = new Map();
  #bookingReferences = new Map();
  #users = new Map();
  #waitlistEntries = new Map();

  // Create an account in the in-memory repository for API tests.
  async createUser(user) {
    if ([...this.#users.values()].some((saved) => saved.email === user.email)) {
      throw new DomainError("EMAIL_TAKEN", "An account with this email already exists.");
    }
    this.#users.set(user.id, copy(user));
    return copy(user);
  }

  // Find an in-memory account by email.
  async getUserByEmail(email) {
    const user = [...this.#users.values()].find((saved) => saved.email === email);
    return user ? copy(user) : null;
  }

  // Find an in-memory account by id.
  async getUserById(id) {
    const user = this.#users.get(id);
    return user ? copy(user) : null;
  }

  // Keep compatibility with services that create temporary domain users.
  async ensureUser(id) {
    if (!this.#users.has(id)) this.#users.set(id, { id, email: null, role: null });
    return id;
  }

  // Find an event by id, or return null when it does not exist.
  async getEvent(id) {
    const event = this.#events.get(id);
    return event ? copy(event) : null;
  }

  // Return copies of all saved events.
  async listEvents() {
    return [...this.#events.values()].map(copy);
  }

  // Save or replace one event.
  async saveEvent(event) {
    if (!event || typeof event.id !== "string") {
      throw new DomainError("VALIDATION", "A saved event needs an id.");
    }
    this.#events.set(event.id, copy(event));
    return copy(event);
  }

  // Find a ticket tier by id, or return null.
  async getTier(id) {
    const tier = this.#tiers.get(id);
    return tier ? copy(tier) : null;
  }

  // Return copies of all saved ticket tiers.
  async listTiers() {
    return [...this.#tiers.values()].map(copy);
  }

  // Save or replace one ticket tier.
  async saveTier(tier) {
    if (!tier || typeof tier.id !== "string") {
      throw new DomainError("VALIDATION", "A saved ticket tier needs an id.");
    }
    this.#tiers.set(tier.id, copy(tier));
    return copy(tier);
  }

  // Find a booking by its id, or return null.
  async getBooking(id) {
    const booking = this.#bookings.get(id);
    return booking ? copy(booking) : null;
  }

  // Find a booking by its public reference, or return null.
  async getBookingByReference(reference) {
    const bookingId = this.#bookingReferences.get(reference);
    return bookingId ? this.getBooking(bookingId) : null;
  }

  // Admit one paid ticket; a second concurrent call sees the changed status.
  async checkInBooking(reference, eventId, checkedInAt) {
    const bookingId = this.#bookingReferences.get(reference);
    const booking = bookingId ? this.#bookings.get(bookingId) : null;
    if (!booking || booking.eventId !== eventId || booking.status !== "paid" || booking.checkedInAt) return 0;
    booking.status = "checked_in";
    booking.checkedInAt = checkedInAt;
    return 1;
  }

  // Return copies of all saved bookings.
  async listBookings() {
    return [...this.#bookings.values()].map(copy);
  }

  // Save a booking and keep its reference lookup index in sync.
  async saveBooking(booking) {
    if (!booking || typeof booking.id !== "string" || typeof booking.reference !== "string") {
      throw new DomainError("VALIDATION", "A saved booking needs an id and reference.");
    }

    const existingId = this.#bookingReferences.get(booking.reference);
    if (existingId && existingId !== booking.id) {
      throw new DomainError("CONFLICT", "That booking reference is already in use.");
    }

    const previous = this.#bookings.get(booking.id);
    if (previous && previous.reference !== booking.reference) {
      this.#bookingReferences.delete(previous.reference);
    }
    this.#bookings.set(booking.id, copy(booking));
    this.#bookingReferences.set(booking.reference, booking.id);
    return copy(booking);
  }

  // Change a booking once and release its seats in the same in-memory operation.
  async cancelBookingAndRelease(id, { expectedStatus, status, refundKobo = 0, expiredAt = null }) {
    const booking = this.#bookings.get(id);
    const tier = booking && this.#tiers.get(booking.tierId);
    if (!booking || booking.status !== expectedStatus || !tier || tier.sold < booking.quantity) {
      throw new DomainError("CONFLICT", "The booking or its reserved seats changed.");
    }
    booking.status = status;
    if (status === "refunded") booking.refundKobo = refundKobo;
    if (expiredAt) booking.expiredAt = expiredAt;
    tier.sold -= booking.quantity;
    return { booking: copy(booking), tierId: tier.id };
  }

  // Add a unique attendee to a sold-out tier's FIFO waitlist.
  async joinWaitlistEntry(entry) {
    const tier = this.#tiers.get(entry.tierId);
    if (!tier) throw new DomainError("NOT_FOUND", "Ticket tier was not found.");
    if (tier.sold < tier.capacity) throw new DomainError("NOT_SOLD_OUT", "This ticket tier still has seats.");
    const existing = [...this.#waitlistEntries.values()].find((saved) =>
      saved.tierId === entry.tierId && saved.userId === entry.userId
      && ["waiting", "offered"].includes(saved.status));
    if (existing) throw new DomainError("ALREADY_ON_WAITLIST", "You are already on this waitlist.");
    this.#waitlistEntries.set(entry.id, copy(entry));
    return copy(entry);
  }

  // Reserve one available seat for the first waiting attendee.
  async offerNextWaitlistEntry(tierId, offeredAt, expiresAt) {
    const tier = this.#tiers.get(tierId);
    if (!tier || tier.sold >= tier.capacity) return null;
    const entry = [...this.#waitlistEntries.values()].find((saved) =>
      saved.tierId === tierId && saved.status === "waiting");
    if (!entry) return null;
    entry.status = "offered";
    entry.offeredAt = offeredAt;
    entry.expiresAt = expiresAt;
    tier.sold += 1;
    return copy(entry);
  }

  // Expire timed offers and release the seat held for each one.
  async expireWaitlistOffers(now) {
    const expiredTiers = [];
    for (const entry of this.#waitlistEntries.values()) {
      if (entry.status !== "offered" || entry.expiresAt > now) continue;
      entry.status = "expired";
      const tier = this.#tiers.get(entry.tierId);
      if (tier && tier.sold > 0) {
        tier.sold -= 1;
        expiredTiers.push(tier.id);
      }
    }
    return expiredTiers;
  }

  // Return active offers belonging to one attendee.
  async listWaitlistOffers(userId) {
    return [...this.#waitlistEntries.values()]
      .filter((entry) => entry.userId === userId && entry.status === "offered")
      .map((entry) => ({
        ...copy(entry),
        eventTitle: this.#events.get(entry.eventId)?.title ?? "Event",
        tierName: this.#tiers.get(entry.tierId)?.name ?? "Ticket",
      }));
  }

  // Find a waitlist entry only for the attendee who owns it, including expired offers.
  async getWaitlistEntry(id, userId) {
    const entry = this.#waitlistEntries.get(id);
    return entry && entry.userId === userId ? copy(entry) : null;
  }

  // Accept one live offer and turn its held seat into a pending booking.
  async acceptWaitlistOffer(id, userId, now, booking) {
    const entry = this.#waitlistEntries.get(id);
    if (!entry || entry.userId !== userId) throw new DomainError("NOT_FOUND", "Waitlist offer was not found.");
    if (entry.status !== "offered" || entry.expiresAt <= now) {
      if (entry.status === "offered") {
        entry.status = "expired";
        const tier = this.#tiers.get(entry.tierId);
        if (tier && tier.sold > 0) tier.sold -= 1;
      }
      throw new DomainError("OFFER_EXPIRED", "This waitlist offer has expired.");
    }
    entry.status = "accepted";
    this.#bookings.set(booking.id, copy(booking));
    this.#bookingReferences.set(booking.reference, booking.id);
    return { booking: copy(booking), tierId: entry.tierId };
  }

  // Expire stale pending bookings, releasing each reservation only once.
  async expirePendingBookings(cutoff, expiredAt) {
    const expired = [];
    for (const booking of this.#bookings.values()) {
      if (booking.status !== "pending" || !booking.createdAt || booking.createdAt > cutoff) continue;
      const tier = this.#tiers.get(booking.tierId);
      if (!tier || tier.sold < booking.quantity) continue;
      booking.status = "cancelled";
      booking.expiredAt = expiredAt;
      tier.sold -= booking.quantity;
      expired.push({ booking: copy(booking), tierId: tier.id });
    }
    return expired;
  }

  // Return a consistent set of plain records for the domain rules to use.
  async getSnapshot() {
    const [events, tiers, bookings] = await Promise.all([
      this.listEvents(),
      this.listTiers(),
      this.listBookings(),
    ]);
    return { events, tiers, bookings };
  }
}
