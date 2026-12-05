import { DomainError } from "../domain/errors.js";
import {
  addTier as addDomainTier,
  createEvent as createDomainEvent,
  listEventSummaries,
  publishEvent as publishDomainEvent,
  unpublishEvent as unpublishDomainEvent,
} from "../domain/inventory.js";
import { searchEvents as searchDomainEvents } from "../domain/eventSearch.js";
import { loadDomainStore } from "./domainStore.js";

// Validate the temporary caller identity used before login is added in Build 7.
function requireUserId(userId) {
  if (typeof userId !== "string" || userId.trim() === "") {
    throw new DomainError("AUTHENTICATION_REQUIRED", "Send an x-user-id header.");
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
export async function searchEvents(repository, criteria, sortBy = "date") {
  const store = await loadDomainStore(repository);
  return searchDomainEvents(listEventSummaries(store), criteria, sortBy);
}
