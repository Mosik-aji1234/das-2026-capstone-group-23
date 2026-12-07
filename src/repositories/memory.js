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
