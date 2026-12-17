import { clearSession, getToken, saveSession } from "./session.js";

// Send one JSON request and attach the saved bearer token when available.
async function request(path, options = {}) {
  const headers = { Accept: "application/json" };
  const token = options.auth === false ? "" : getToken();
  if (token) headers.Authorization = "Bearer " + token;
  if (options.body !== undefined) headers["Content-Type"] = "application/json";

  let response;
  try {
    response = await fetch(path, {
      method: options.method ?? "GET",
      headers,
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
    });
  } catch {
    throw { error: { code: "NETWORK_ERROR", message: "The server could not be reached. Is it running?" } };
  }

  let result;
  try {
    result = await response.json();
  } catch {
    result = { error: { code: "INVALID_RESPONSE", message: "The server returned an unreadable response." } };
  }
  if (!response.ok) {
    if (result.error?.code === "UNAUTHENTICATED") clearSession();
    throw result.error ? result : {
      error: { code: "REQUEST_FAILED", message: "The request could not be completed." },
    };
  }
  return result;
}

// Create an account and keep the signed token for later protected requests.
export async function signup(details) {
  const session = await request("/api/auth/signup", {
    method: "POST", body: details, auth: false,
  });
  saveSession(session);
  return session;
}

// Log in and save the returned token and public profile.
export async function login(credentials) {
  const session = await request("/api/auth/login", {
    method: "POST", body: credentials, auth: false,
  });
  saveSession(session);
  return session;
}

// Return the current account profile from the protected endpoint.
export async function getCurrentUser() {
  return request("/api/auth/me");
}

// Search and sort public event results using the API query parameters.
export async function listEvents(criteria = {}) {
  const query = new URLSearchParams();
  for (const key of ["q", "city", "from", "to", "sortBy", "maxPriceCents"]) {
    if (criteria[key] !== undefined && criteria[key] !== null && criteria[key] !== "") {
      query.set(key, String(criteria[key]));
    }
  }
  if (criteria.onlyAvailable === true) query.set("onlyAvailable", "true");
  const queryText = query.toString();
  const suffix = queryText ? "?" + queryText : "";
  return request("/api/events" + suffix, { auth: false });
}

// Load public event details for the event and ticket page.
export async function getEvent(eventId) {
  return request("/api/events/" + encodeURIComponent(eventId), { auth: false });
}

// Create an attendee's pending booking using the signed-in account.
export async function createBooking(details) {
  return request("/api/bookings", { method: "POST", body: details });
}

// Pay without sending the mock card code to the API or storing it.
export async function pay(reference, cardDetails = {}) {
  const cardCode = String(cardDetails.cardCode ?? "").trim();
  if (cardCode !== "4242" && cardCode !== "4000") {
    throw {
      error: {
        code: "INVALID_CARD_CODE",
        message: "Use 4242 to approve or 4000 to simulate a decline.",
      },
    };
  }
  return request("/api/bookings/" + encodeURIComponent(reference) + "/pay", {
    method: "POST",
    body: { decline: cardCode === "4000" },
  });
}

// Cancel an unpaid booking owned by the signed-in attendee.
export async function cancelBooking(reference) {
  return request("/api/bookings/" + encodeURIComponent(reference) + "/cancel", {
    method: "POST",
  });
}

// Preview an attendee's refund before their cancellation is confirmed.
export async function previewRefund(reference) {
  return request("/api/bookings/" + encodeURIComponent(reference) + "/refund");
}

// Join the queue for one sold-out ticket tier.
export async function joinWaitlist(details) {
  return request("/api/waitlist", { method: "POST", body: details });
}

// List active offers addressed to the signed-in attendee.
export async function listWaitlistOffers() {
  return request("/api/waitlist/offers");
}

// Accept a waitlist offer before its countdown reaches zero.
export async function acceptWaitlistOffer(id) {
  return request("/api/waitlist/" + encodeURIComponent(id) + "/accept", { method: "POST" });
}

// Ask staff check-in to verify and automically admit a signed ticket code.
export async function checkInTicket(eventId, code) {
  return request("/api/checkin", { method: "POST", body: { eventId, code } });
}

// Return only the current attendee's booking list.
export async function listMyBookings() {
  return request("/api/bookings");
}

// Return only events owned by the signed-in organizer.
export async function listOrganizerEvents() {
  return request("/api/organizer/events");
}

// Create an organizer's new draft event.
export async function createEvent(details) {
  return request("/api/events", { method: "POST", body: details });
}

// Edit a draft event owned by the signed-in organizer.
export async function editEvent(eventId, details) {
  return request("/api/events/" + encodeURIComponent(eventId), {
    method: "PATCH", body: details,
  });
}

// Add a ticket tier to an organizer-owned draft event.
export async function addTier(eventId, details) {
  return request("/api/events/" + encodeURIComponent(eventId) + "/tiers", {
    method: "POST", body: details,
  });
}

// Edit an existing tier on a draft event owned by the signed-in organizer.
export async function editTier(eventId, tierId, details) {
  return request(
    "/api/events/" + encodeURIComponent(eventId) + "/tiers/" + encodeURIComponent(tierId),
    { method: "PATCH", body: details },
  );
}

// Publish an organizer-owned event once it has at least one ticket tier.
export async function publishEvent(eventId) {
  return request("/api/events/" + encodeURIComponent(eventId) + "/publish", {
    method: "POST",
  });
}

// Return a published organizer event to draft so it disappears from public search.
export async function unpublishEvent(eventId) {
  return request("/api/events/" + encodeURIComponent(eventId) + "/unpublish", {
    method: "POST",
  });
}
