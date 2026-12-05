import { DomainError } from "../domain/errors.js";
import { createDefaultRouter } from "./app.js";
import {
  addTier,
  createEvent,
  publishEvent,
  searchEvents,
  unpublishEvent,
} from "../services/eventService.js";
import {
  cancelBooking,
  createBooking,
  payBooking,
} from "../services/bookingService.js";

// Read the temporary caller id from the request headers.
function userIdFrom(request) {
  const userId = request.headers["x-user-id"];
  if (typeof userId !== "string" || userId.trim() === "") {
    throw new DomainError("AUTHENTICATION_REQUIRED", "Send an x-user-id header.");
  }
  return userId.trim();
}

// Convert URL query parameters into the domain search criteria.
function searchCriteria(url) {
  const query = url.searchParams;
  const criteria = {};
  for (const key of ["q", "city", "from", "to"]) {
    if (query.has(key)) criteria[key] = query.get(key);
  }

  if (query.has("maxPriceCents")) {
    const value = query.get("maxPriceCents");
    if (!/^\d+$/.test(value)) {
      throw new DomainError("VALIDATION", "Maximum price must be a whole number of kobo.");
    }
    criteria.maxPriceCents = Number(value);
  }
  if (query.has("onlyAvailable")) {
    const value = query.get("onlyAvailable");
    if (value !== "true" && value !== "false") {
      throw new DomainError("VALIDATION", "onlyAvailable must be true or false.");
    }
    criteria.onlyAvailable = value === "true";
  }

  return { criteria, sortBy: query.get("sortBy") ?? "date" };
}

// Build all Build 4 API routes around injected persistence and payment services.
export function createApiRouter({ repository, paymentGateway } = {}) {
  if (!repository || typeof repository.getSnapshot !== "function"
    || typeof repository.saveEvent !== "function"
    || typeof repository.saveTier !== "function"
    || typeof repository.saveBooking !== "function"
    || !paymentGateway || typeof paymentGateway.charge !== "function") {
    throw new DomainError("VALIDATION", "The API needs a repository and payment gateway.");
  }

  const router = createDefaultRouter();

  router.add("POST", "/api/events", async ({ body, request }) => ({
    status: 201,
    body: { event: await createEvent(repository, userIdFrom(request), body) },
  }));

  router.add("POST", "/api/events/:id/tiers", async ({ body, params, request }) => ({
    status: 201,
    body: { tier: await addTier(repository, userIdFrom(request), params.id, body) },
  }));

  router.add("POST", "/api/events/:id/publish", async ({ params, request }) => ({
    status: 200,
    body: { event: await publishEvent(repository, userIdFrom(request), params.id) },
  }));

  router.add("POST", "/api/events/:id/unpublish", async ({ params, request }) => ({
    status: 200,
    body: { event: await unpublishEvent(repository, userIdFrom(request), params.id) },
  }));

  router.add("GET", "/api/events", async ({ url }) => {
    const { criteria, sortBy } = searchCriteria(url);
    return { status: 200, body: { events: await searchEvents(repository, criteria, sortBy) } };
  });

  router.add("POST", "/api/bookings", async ({ body, request }) => ({
    status: 201,
    body: { booking: await createBooking(repository, userIdFrom(request), body) },
  }));

  router.add("POST", "/api/bookings/:reference/pay", async ({ body, params, request }) => ({
    status: 200,
    body: await payBooking(
      repository,
      paymentGateway,
      userIdFrom(request),
      params.reference,
      body ?? {},
    ),
  }));

  router.add("POST", "/api/bookings/:reference/cancel", async ({ params, request }) => ({
    status: 200,
    body: {
      booking: await cancelBooking(repository, userIdFrom(request), params.reference),
    },
  }));

  return router;
}
