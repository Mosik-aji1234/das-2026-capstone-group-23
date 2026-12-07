# Build 1: Domain-core capabilities

Build 1 runs in the terminal only. These are the user outcomes the domain rules
prepare for; they are not yet reachable from a website or API. The full stories
are completed in later Builds.

| Role | What they do in this phase | Build 1 outcome |
|---|---|---|
| Organizer | Sets up an event and a ticket tier with a price in whole kobo and a seat capacity. | The terminal model has an event and a tier that can be booked. |
| Attendee | Books between 1 and 10 tickets when enough seats are available. | A booking is recorded with a readable reference and the correct total; seats decrease by the quantity booked. |
| Attendee | Tries to book more tickets than remain. | The booking is refused with `SOLD_OUT`, and inventory stays unchanged. |
| Attendee | Joins the waitlist when the tier is sold out. | Their entry is placed behind earlier waitlist entries; when seats are freed, the next person can be identified. |
| Attendee | Cancels an active booking. | The booking is marked cancelled and its seats are released exactly once. |
| Attendee | Looks up a booking using its reference. | The booking is found directly through a `Map` lookup. |

There is no visitor-facing browse or purchase flow in Build 1. Search, public
event pages, and the other full user journeys are introduced in later Builds.

## Build 1 definition of done

- `npm run demo` shows a sell-out, a refused booking, two waitlist entries,
  reference lookup, cancellation, and the next person in line.
- `npm run benchmark` compares `Array.find` with `Map.get` and explains their
  average lookup complexity.
- The work is delivered from a `build-1` branch through a pull request to `main`.

## Build 2: Event search, sorting, backlog, and first tests

Build 2 adds organizer event setup and publishing rules, plus attendee event
discovery and ticket booking rules. The stories below describe what each role
can achieve in this phase. The website and API connections come in later Builds.

| ID | Role | What they do | What they achieve in Build 2 |
|---|---|---|---|
| S02 | Organizer | Creates an event with a title, city, venue, and valid date. | Gets a saved draft with a new id; drafts stay out of public results. |
| S03 | Organizer | Adds ticket tiers with whole-kobo prices and seat capacities. | Can set up ticket types and see their initial inventory. |
| S04 | Organizer | Publishes an event with tiers and can later unpublish it. | Controls whether the event appears in the public event list. |
| S05 | Attendee | Searches, filters, and sorts published event summaries. | Can find events by text, city, date, price, and availability. |
| S06 | Attendee | Books 1 to 10 tickets from a published event's tier. | Gets a pending booking when seats remain; an invalid or sold-out request changes nothing. |

The public website and API are not part of this build, so Build 2 implements
these outcomes as domain rules and tests. It has no visitor-facing story yet.

### Build 2 acceptance criteria

**S02 — Organizer creates events**

- Given an organizer, when they create an event with title, city, venue, and a
  valid date, then it is saved as a hidden draft with a new id.
- Given a missing title or city, or an invalid date, when they create the event,
  then `VALIDATION` is returned and nothing is saved.

**S03 — Organizer adds ticket tiers**

- Given a draft event, when the organizer adds General for 500000 kobo with
  capacity 100, then the tier has 0 sold and 100 seats available.
- Given an invalid fractional price or a capacity below 1, when the organizer
  adds a tier, then `VALIDATION` is returned.
- Given an unknown event id, when the organizer adds a tier, then `NOT_FOUND` is
  returned.

**S04 — Organizer controls publishing**

- Given a draft event with a ticket tier, when the organizer publishes it, then
  it appears in the public list.
- Given a draft event with no ticket tiers, when the organizer publishes it,
  then `INVALID_STATE` is returned and it remains hidden.
- Given a published event, when the organizer unpublishes it, then it becomes a
  draft and is hidden from the public list.

**S05 — Attendee finds events**

- Searching for `JAZZ` matches the event titled Abuja Jazz Night regardless of
  letter case.
- Filtering by `lagos` returns only events in Lagos regardless of letter case.
- A maximum price keeps only events whose cheapest tier is within the limit;
  events without tiers are excluded from this filter. The Build 2 function name
  is `maxPriceCents`, and its value is a whole number of kobo in this project.
- Sorting by date puts earlier calendar days first; events on the same day are
  ordered by title, then id.
- An event at 5 PM on 5 December is included when filtering through
  `2026-12-05`.
- A malformed date, fractional price limit, or unknown sort option returns
  `VALIDATION`.
- Sorting by availability puts the event with the most seats left first, and
  filtering to only available events leaves sold-out events out.
- Filtering and sorting return new lists without changing their input list.

**S06 — Attendee books tickets**

- Given a published event with 3 seats left, when the attendee books 2, then a
  pending booking is created, the total uses whole kobo, and 1 seat remains.
- Given 1 seat left, when the attendee books 2, then `SOLD_OUT` is returned and
  no booking or inventory is changed.
- Given a quantity of 0, a negative number, a fraction, or more than 10, when
  the attendee books, then `VALIDATION` is returned.

**S16 — Team runs tests**

- Given the project, when a team member runs `npm test`, then all tests run and
  the command exits unsuccessfully if any test fails. CI on every push is added
  in Build 9.

## Definition of done

- Each domain behavior criterion for the current build has an automated test,
  including relevant edge cases; the `npm test` workflow itself is run as a
  project check.
- Stories are connected to the API and screen in the later Builds where those
  surfaces are delivered.
- Important AI prompts and corrections are recorded in `docs/ai-log.md`.
- Work is reviewed and merged through a pull request.

## Build 3: Architecture, state machine, and server skeleton

Build 3 adds no completed product story. It prepares the booking rules and
server that later attendee stories will use. A visitor can load the static
placeholder page, while `/health` is a server check rather than a product
feature.

| Role | What they will do | What Build 3 provides |
|---|---|---|
| Attendee | Pay for a pending booking, cancel it, or receive a refund in a later build. | An explicit state machine that allows or rejects those future changes. |
| Attendee | Present a paid booking for check-in in a later build. | A `paid` to `checked_in` transition and final-state protection. |
| Visitor | Open the public site. | A static HTML page served from `public/`; no event browsing flow is included yet. |

The allowed and final booking states are documented in
[`docs/architecture.md`](architecture.md). The server answers `GET /health`
with `{"status":"ok"}` and serves files from `public/`.

### Build 3 definition of done

- Architecture layers, data model, and booking states are shown in
  `docs/architecture.md`.
- Tests cover every allowed and disallowed booking-state move.
- The server starts, a real HTTP request to `/health` returns success, malformed
  JSON returns a JSON 400, and unknown API paths return JSON 404.
- Static requests cannot escape the `public/` directory.

## Build 4: Working REST API in memory

Build 4 makes the organizer and attendee actions available through the API.
Visitors can search the public event list; write requests use the temporary
`x-user-id` header until login is added in Build 7.

| ID | Role | What they do through the API | What they achieve |
|---|---|---|---|
| S02 | Organizer | Creates an event. | Receives a draft event with an id. |
| S03 | Organizer | Adds ticket tiers to their draft event. | Sets whole-kobo prices and capacity. |
| S04 | Organizer | Publishes or unpublishes their event. | Controls its presence in public search. |
| S05 | Visitor / Attendee | Searches and sorts public events. | Finds published events by text, city, dates, price, and availability. |
| S06 | Attendee | Books 1 to 10 tickets. | Receives a pending booking and reference, or a clear error if the request fails. |
| S07 | Attendee | Pays for their pending booking using the mock payment result. | Confirms the booking, or can retry after a simulated decline. |
| S06 | Attendee | Cancels their own unpaid booking. | Releases the reserved seats; paid bookings wait for the refund build. |

The API examples and response shapes are in
[`docs/api-examples.md`](api-examples.md). The Build 2 criteria for S02 to
S06 apply here through HTTP as well; S07 criteria are listed in `docs/build-4.md`.

### Build 4 definition of done

- Every request in `docs/api-examples.md` works against the running server.
- Success and error responses are JSON; errors use
  `{"error":{"code":"...","message":"..."}}` and never include a stack trace.
- API-level tests start the real HTTP server and cover the main stories.

## Build 5: SQLite and the overselling fix

SQLite keeps event, ticket, and booking records after the server restarts.
The attendee story adds reliable last-seat sales under concurrent booking
requests.

| ID | Role | What they do in this phase | What they achieve |
|---|---|---|---|
| S08 | Attendee | Tries to book the last seat while 49 other attendees try at the same time. | Exactly one booking succeeds, the other requests get `SOLD_OUT`, and inventory never exceeds capacity. |
| S08 support | Visitor | Opens public event search after the server restarts. | Previously published events and their available seats remain visible. |

### Build 5 definition of done

- `npm run oversell` shows the old in-memory race and the SQLite result.
- `npm test` proves 50 simultaneous requests yield one successful last-seat
  booking, 49 `SOLD_OUT` errors, and persistent saved data after reopening the
  database.
- `npm run seed` adds one sample published event, and running it again does
  not duplicate it.

## Build 6: Frontend on mock data

The visitor can explore the event list. Attendees can filter events, choose
available tickets, and complete a simulated checkout without a real payment.

| ID | Role | What they do in this phase | What they achieve |
|---|---|---|---|
| S05 | Visitor / Attendee | Searches event names and venues, filters by city, date range, maximum price, and availability, and sorts the results. | Finds published events that fit their plans and budget. |
| S06 | Attendee | Opens an event, chooses up to 10 tickets from a tier, and starts checkout. | Gets a pending booking and a ten-minute seat hold; sold-out tiers are marked and cannot be selected. |
| S07 | Attendee | Enters a mock card code at checkout. | Confirms the booking on success, or sees a decline message and can retry before the hold expires. |

### Build 6 definition of done

- Visitors can browse, filter, and sort the mock event list.
- Attendees can select tickets, see the checkout countdown, and complete a
  mock payment.
- Sold-out tiers cannot be booked; a declined mock payment leaves checkout
  open for another attempt.

## Build 7: Login, roles, and a connected app

Visitors can create an account or log in. Attendees see only their own
bookings, and organizers manage only the events they created. The browser now
uses the real API for account, event, booking, and payment actions.

| ID | Role | What they do in this phase | What they achieve |
|---|---|---|---|
| S01 | Visitor | Signs up as an attendee, organizer, or staff member, or logs in with an existing account. | Receives a signed login session; passwords are stored as salted hashes. |
| S13 | Attendee | Opens the My Tickets page, reads or cancels their booking. | Sees only their own bookings; other attendees' booking references are hidden. |
| S02 | Organizer | Creates an event from the organizer dashboard. | Gets a saved draft associated with their account. |
| S03 | Organizer | Adds ticket tiers with whole-kobo prices and capacity. | Configures ticket choices for their own draft event. |
| S04 | Organizer | Publishes or unpublishes their event. | Controls whether it appears in public event search. |
| S05 | Visitor | Searches and filters public events. | Finds an event without needing an account. |
| S06–S07 | Attendee | Books tickets and pays with the mock payment flow. | Uses API-backed bookings and can retry a declined mock payment. |

### Build 7 definition of done

- In the browser, an organizer can sign up, create an event, add a tier, and
  publish it; an attendee can sign up separately, book it, and pay.
- Attendees cannot read one another's bookings, and organizers cannot edit
  another organizer's events.
- `npm test` covers signup/login, bad and expired tokens, wrong-role requests,
  and private booking access.

## Build 8: Refunds, waitlists, and expiry

Attendees can cancel paid bookings with a refund based on time before the event,
join the queue when a ticket tier sells out, accept a timed offer, and rely on
expired unpaid holds to return seats. Visitors can still discover published
events and see sold-out tiers with a waitlist option.

| ID | Role | What they do in this phase | What they achieve |
|---|---|---|---|
| S09 | Attendee | Previews the refund and confirms cancellation of a paid booking. | Receives 100% at least 7 days before, 50% from 2 to under 7 days, and 0% under 2 days; seats are released once. |
| S10 | Attendee | Leaves checkout unpaid or tries to pay after the hold expires. | The maintenance job cancels the old hold, returns its seats once, and rejects late payment with `BOOKING_EXPIRED`. |
| S11 | Attendee | Joins a sold-out ticket tier's waitlist. | Joins at the end of the line once; available tiers reject the request. |
| S12 | Attendee | Checks My Tickets and accepts a timed offer. | Sees the offer countdown and can claim its reserved seat; expiry passes that seat to the next person. |
| S05 | Visitor | Opens an event whose ticket tier has sold out. | Sees that tickets are sold out and can sign in to join the waitlist. |

### Build 8 definition of done

- `npm test` covers the exact refund boundaries, repeat cancellation, FIFO
  waitlists, offer expiry and handoff, and pending-hold expiry.
- The attendee page previews the refund before confirmation, the event page
  offers waitlist signup for sold-out tiers, and My Tickets shows timed offers.
- [The debugging exercise write-up](debugging-exercise.md) records the
  reproduction, root cause, fix, and regression check.

## Build 9: QR check-in and demo security

An attendee's paid ticket displays a signed QR code. Event staff can scan the
code or paste it into the check-in page. The database records the first scan,
and the app rejects tickets for a different event, invalid or cancelled
tickets, and duplicate scans.

| ID | Role | What they do in this phase | What they achieve |
|---|---|---|---|
| S07 | Attendee | Opens My Tickets after paying. | Sees a QR code signed for their booking; it contains no name or email. |
| S14 | Staff | Selects an event and scans or pastes an attendee's QR code. | Admits a paid ticket for that event and records the check-in time. |
| S15 | Staff | Scans an edited, wrong-event, cancelled, refunded, or already-used code. | Gets a clear rejection; a duplicate shows when the first scan succeeded. |
| S15 concurrency | Staff | Two staff members scan one paid ticket at the same time. | Exactly one scan is admitted; the other receives the first scan time. |
| S05 | Visitor | Browses published event listings. | Continues to discover events without signing in. |
| S16 | Team | Pushes a branch or opens a pull request. | Sees the automated Node 22 test result before merging. |

### Build 9 definition of done

- A published event can be booked and paid for, its QR appears in My Tickets,
  and staff can check it in once through the browser.
- Tests cover forged, duplicate, cancelled, wrong-role, and simultaneous
  scans, and `npm test` passes.
- GitHub Actions runs `npm test` on pushes and pull requests.
- The Build 9 AI log includes a concrete implementation mistake and correction
  for the capstone demo.
