import { DomainError } from "../domain/errors.js";
import { createDefaultRouter } from "./app.js";
import { requireRole, requireUser } from "./guards.js";
import { registerAuthRoutes } from "../routes/auth.js";
import {
  addTier,
  createEvent,
  editEvent,
  editTier,
  getPublicEvent,
  listOrganizerEvents,
  publishEvent,
  searchEvents,
  unpublishEvent,
} from "../services/eventService.js";
import {
  cancelBooking,
  createBooking,
  getBookingForUser,
  listBookingsForUser,
  payBooking,
  previewBookingRefund,
} from "../services/bookingService.js";
import { joinWaitlist, acceptWaitlistOffer } from "../services/waitlistService.js";
import { systemClock } from "../lib/clock.js";
import { requireTicketTokenSecret } from "../lib/ticketToken.js";
import { createRateLimiter } from "../lib/rateLimit.js";
import { checkInTicket } from "../services/checkinService.js";
import { requireTokenSecret } from "../lib/token.js";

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

// Build authenticated API routes around the repository and mock payment gateway.
export function createApiRouter({
  repository, paymentGateway, tokenSecret, ticketTokenSecret, clock = systemClock,
} = {}) {
  if (!repository || typeof repository.getSnapshot !== "function"
    || typeof repository.saveEvent !== "function"
    || typeof repository.saveTier !== "function"
    || typeof repository.saveBooking !== "function"
    || typeof repository.getUserById !== "function"
    || typeof repository.getUserByEmail !== "function"
    || typeof repository.createUser !== "function"
    || !paymentGateway || typeof paymentGateway.charge !== "function") {
    throw new DomainError("VALIDATION", "The API needs a repository, account store, and payment gateway.");
  }
  const secret = requireTokenSecret(tokenSecret);
  const ticketSecret = requireTicketTokenSecret(ticketTokenSecret, secret);
  const loginLimiter = createRateLimiter({ limit: 8, windowMs: 15 * 60 * 1000 });
  const checkinLimiter = createRateLimiter({ limit: 60, windowMs: 60 * 1000 });
  const router = createDefaultRouter();
  registerAuthRoutes(router, { repository, tokenSecret: secret, loginLimiter });

  router.add("POST", "/api/events", async ({ body, request }) => {
    const user = requireRole(await requireUser(request, repository, secret), "organizer");
    return { status: 201, body: { event: await createEvent(repository, user.id, body) } };
  });

  router.add("PUT", "/api/events/:id", async ({ body, params, request }) => {
    const user = requireRole(await requireUser(request, repository, secret), "organizer");
    return { status: 200, body: { event: await editEvent(repository, user.id, params.id, body) } };
  });

  router.add("PATCH", "/api/events/:id", async ({ body, params, request }) => {
    const user = requireRole(await requireUser(request, repository, secret), "organizer");
    return { status: 200, body: { event: await editEvent(repository, user.id, params.id, body) } };
  });

  router.add("POST", "/api/events/:id/tiers", async ({ body, params, request }) => {
    const user = requireRole(await requireUser(request, repository, secret), "organizer");
    return { status: 201, body: { tier: await addTier(repository, user.id, params.id, body) } };
  });

  router.add("PUT", "/api/events/:id/tiers/:tierId", async ({ body, params, request }) => {
    const user = requireRole(await requireUser(request, repository, secret), "organizer");
    return { status: 200, body: { tier: await editTier(repository, user.id, params.id, params.tierId, body) } };
  });

  router.add("PATCH", "/api/events/:id/tiers/:tierId", async ({ body, params, request }) => {
    const user = requireRole(await requireUser(request, repository, secret), "organizer");
    return { status: 200, body: { tier: await editTier(repository, user.id, params.id, params.tierId, body) } };
  });

  router.add("POST", "/api/events/:id/publish", async ({ params, request }) => {
    const user = requireRole(await requireUser(request, repository, secret), "organizer");
    return { status: 200, body: { event: await publishEvent(repository, user.id, params.id) } };
  });

  router.add("POST", "/api/events/:id/unpublish", async ({ params, request }) => {
    const user = requireRole(await requireUser(request, repository, secret), "organizer");
    return { status: 200, body: { event: await unpublishEvent(repository, user.id, params.id) } };
  });

  router.add("GET", "/api/organizer/events", async ({ request }) => {
    const user = requireRole(await requireUser(request, repository, secret), "organizer");
    return { status: 200, body: { events: await listOrganizerEvents(repository, user.id, clock) } };
  });

  router.add("GET", "/api/events", async ({ url }) => {
    const { criteria, sortBy } = searchCriteria(url);
    return { status: 200, body: { events: await searchEvents(repository, criteria, sortBy, clock) } };
  });

  router.add("GET", "/api/events/:id", async ({ params }) => ({
    status: 200,
    body: { event: await getPublicEvent(repository, params.id, clock) },
  }));

  router.add("POST", "/api/bookings", async ({ body, request }) => {
    const user = requireRole(await requireUser(request, repository, secret), "attendee");
    return { status: 201, body: { booking: await createBooking(repository, user.id, body, clock) } };
  });

  router.add("GET", "/api/bookings", async ({ request }) => {
    const user = requireRole(await requireUser(request, repository, secret), "attendee");
    return {
      status: 200,
      body: { bookings: await listBookingsForUser(repository, user.id, ticketSecret, clock) },
    };
  });

  router.add("GET", "/api/bookings/:reference", async ({ params, request }) => {
    const user = requireRole(await requireUser(request, repository, secret), "attendee");
    return { status: 200, body: { booking: await getBookingForUser(repository, user.id, params.reference) } };
  });

  router.add("POST", "/api/bookings/:reference/pay", async ({ body, params, request }) => {
    const user = requireRole(await requireUser(request, repository, secret), "attendee");
    return {
      status: 200,
      body: await payBooking(repository, paymentGateway, user.id, params.reference, body ?? {}, clock),
    };
  });

  router.add("POST", "/api/bookings/:reference/cancel", async ({ params, request }) => {
    const user = requireRole(await requireUser(request, repository, secret), "attendee");
    return {
      status: 200,
      body: { booking: await cancelBooking(repository, paymentGateway, user.id, params.reference, clock) },
    };
  });

  router.add("GET", "/api/bookings/:reference/refund", async ({ params, request }) => {
    const user = requireRole(await requireUser(request, repository, secret), "attendee");
    return { status: 200, body: await previewBookingRefund(repository, user.id, params.reference, clock) };
  });

  router.add("POST", "/api/waitlist", async ({ body, request }) => {
    const user = requireRole(await requireUser(request, repository, secret), "attendee");
    return { status: 201, body: { entry: await joinWaitlist(repository, user, body, clock) } };
  });

  router.add("GET", "/api/waitlist/offers", async ({ request }) => {
    const user = requireRole(await requireUser(request, repository, secret), "attendee");
    return { status: 200, body: { offers: await repository.listWaitlistOffers(user.id) } };
  });

  router.add("POST", "/api/waitlist/:id/accept", async ({ params, request }) => {
    const user = requireRole(await requireUser(request, repository, secret), "attendee");
    return { status: 201, body: { booking: await acceptWaitlistOffer(repository, user, params.id, clock) } };
  });

  router.add("POST", "/api/checkin", async ({ body, request }) => {
    checkinLimiter(request);
    requireRole(await requireUser(request, repository, secret), "staff");
    const result = await checkInTicket(repository, body?.code, body?.eventId, ticketSecret, clock);
    if (result.status === "duplicate") {
      return {
        status: 409,
        body: {
          error: {
            code: "DUPLICATE_SCAN",
            message: "This ticket was already checked in at " + result.checkedInAt + ".",
            checkedInAt: result.checkedInAt,
          },
        },
      };
    }
    return { status: 200, body: result };
  });

  return router;
}
