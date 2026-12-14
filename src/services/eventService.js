import { DomainError } from "../domain/errors.js";
import {
  addTier as addDomainTier,
  createEvent as createDomainEvent,
  editEvent as editDomainEvent,
  editTier as editDomainTier,
  listEventSummaries,
  publishEvent as publishDomainEvent,
  unpublishEvent as unpublishDomainEvent,
} from "../domain/inventory.js";
import { searchEvents as searchDomainEvents } from "../domain/eventSearch.js";
import { loadDomainStore } from "./domainStore.js";

// Validate the temporary caller identity used before login is added in Build 7.
function requireUserId(userId) {
  if (typeof userId !== "string" || userId.trim() === "") {
    throw new DomainError("UNAUTHENTICATED", "A signed-in account is required.");
  }
  return userId.trim();
}

// Find an event and ensure only its organizer can change it.
function requireOrganizer(event, userId) {
  if (event && event.organizerId !== userId) {
    throw new DomainError("FORBIDDEN", "Only the event organizer can change this event.");
  }
}

// Create a draft event and record the organizer who owns it.
export async function createEvent(repository, userId, details) {
  const organizerId = requireUserId(userId);
  const store = await loadDomainStore(repository);
  const event = createDomainEvent(store, details);
  event.organizerId = organizerId;
  return repository.saveEvent(event);
}

// Edit a draft event owned by the signed-in organizer.
export async function editEvent(repository, userId, eventId, details) {
  const organizerId = requireUserId(userId);
  const store = await loadDomainStore(repository);
  const event = store.events.get(eventId);
  if (!event) throw new DomainError("NOT_FOUND", `Event ${eventId} was not found.`);
  requireOrganizer(event, organizerId);
  const edited = editDomainEvent(store, eventId, details);
  return repository.saveEvent(edited);
}

export const updateEvent = editEvent;

// Add a ticket tier to an organizer's draft event.
export async function addTier(repository, userId, eventId, details) {
  const organizerId = requireUserId(userId);
  const store = await loadDomainStore(repository);
  const event = store.events.get(eventId);
  if (!event) return addDomainTier(store, eventId, details);
  requireOrganizer(event, organizerId);
  if (event.status !== "draft") {
    throw new DomainError("INVALID_STATE", "Ticket tiers can only be added to a draft event.");
  }

  const tier = addDomainTier(store, eventId, details);
  await repository.saveEvent(event);
  return repository.saveTier(tier);
}

// Edit a tier owned by the organizer, while the event is still a draft.
export async function editTier(repository, userId, eventId, tierId, details) {
  const organizerId = requireUserId(userId);
  const store = await loadDomainStore(repository);
  const event = store.events.get(eventId);
  if (!event) throw new DomainError("NOT_FOUND", `Event ${eventId} was not found.`);
  requireOrganizer(event, organizerId);
  const tier = editDomainTier(store, eventId, tierId, details);
  return repository.saveTier(tier);
}

export const updateTier = editTier;

// Publish an organizer's draft event with at least one tier.
export async function publishEvent(repository, userId, eventId) {
  const organizerId = requireUserId(userId);
  const store = await loadDomainStore(repository);
  const event = store.events.get(eventId);
  if (!event) return publishDomainEvent(store, eventId);
  requireOrganizer(event, organizerId);
  const published = publishDomainEvent(store, eventId);
  return repository.saveEvent(published);
}

// Unpublish an organizer's event so it disappears from public search.
export async function unpublishEvent(repository, userId, eventId) {
  const organizerId = requireUserId(userId);
  const store = await loadDomainStore(repository);
  const event = store.events.get(eventId);
  if (!event) return unpublishDomainEvent(store, eventId);
  requireOrganizer(event, organizerId);
  const unpublished = unpublishDomainEvent(store, eventId);
  return repository.saveEvent(unpublished);
}

// Search only published summaries, reusing the domain's filtering and sorting rules.
export async function searchEvents(repository, criteria, sortBy = "date", clock = { now: () => new Date() }) {
  const store = await loadDomainStore(repository);
  return searchDomainEvents(listEventSummaries(store, { now: clock.now() }), criteria, sortBy);
}

// List only the organizer's events, including drafts for their dashboard.
export async function listOrganizerEvents(repository, userId, clock = { now: () => new Date() }) {
  const store = await loadDomainStore(repository);
  const ownedIds = new Set([...store.events.values()]
    .filter((event) => event.organizerId === userId)
    .map((event) => event.id));
  return listEventSummaries(store, { publishedOnly: false, now: clock.now() })
    .filter((event) => ownedIds.has(event.id));
}

// Find a single published event for the public event detail page.
export async function getPublicEvent(repository, eventId, clock = { now: () => new Date() }) {
  const store = await loadDomainStore(repository);
  const event = store.events.get(eventId);
  if (!event || event.status !== "published") {
    throw new DomainError("NOT_FOUND", "Event " + eventId + " was not found.");
  }
  return listEventSummaries(store, { now: clock.now() }).find((summary) => summary.id === eventId);
}
