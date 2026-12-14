# AI log: Group 23

## Build 1: Domain core in the terminal
- **What I asked:** Implement the Build 1 terminal domain, demo, lookup benchmark,
  and document the phase's user outcomes by role.
- **What came back:** Domain errors and IDs, a linked-list FIFO queue, in-memory
  event/tier/booking inventory, cancellation, waitlist and reference lookup,
  plus the demo, benchmark, and Build 1 story notes.
- **What was wrong with it (or "nothing"), and what I changed:** The initial
  implementation needed clearer comments for helper functions and the error
  constructor; those comments were added. Build 1 does not finish end-user
  stories, so the story notes identify these as foundation capabilities rather
  than claiming a website or API flow is complete.

## Build 2: Event search, sorting, backlog, and first tests
**Name:** Moses Ajayi
- **What I asked:** Implement Build 2 search, filters, stable sorting, event
  publishing, story documentation, and tests, using whole kobo for money.
- **What came back:** `mergeSort`, pure event search and sorting functions,
  published-event summaries, publish/unpublish rules, 23 passing Node tests,
  Build 2 stories and the Build 2 acceptance criteria.
- **What was wrong with it (or "nothing"), and what I changed:** The S04 section
  was still a placeholder, so I added three explicit criteria for publishing,
  rejecting a no-tier event, and unpublishing. Build 1 booking now requires a
  published event, so I updated its terminal demo to publish before sales. The
  brief calls its max-price input `maxPriceCents`, so that name stays for API
  consistency; the implementation and story notes treat its value as whole
  kobo, as requested. The README starter already had the `npm test` script, so
  `package.json` did not need a change.

## Build 3: Architecture, state machine, and server skeleton
**Name:** Moses Ajayi
- **What I asked:** Add the Build 3 architecture and state diagrams, explicit
  booking transitions, a small parameterized router, and a static Node HTTP
  server with JSON errors and a health endpoint.
- **What came back:** Mermaid layer/data/state diagrams; the booking state
  machine; validated port configuration; a router and server; a static landing
  page; and tests for state moves, routing, HTTP errors, and path containment.
- **What was wrong with it (or "nothing"), and what I changed:** The Build 3
  brief says there are no new product stories, so the story notes describe the
  attendee flows as future capabilities and the visitor page as a placeholder.
  The repository already used the Build 2 pending state; the new state machine
  keeps that name and adds only the transitions in the brief. No other rules
  from the prompt were unclear.

## Build 4: Working REST API (in memory)
**Name:** Moses Ajayi
- **What I asked:** Implement the in-memory REST API for event setup,
  publishing, public search, ticket booking, mock payment and unpaid
  cancellation. Document the Build 4 user outcomes and provide curl examples,
  while keeping money in whole kobo and requiring `x-user-id` until Build 7.
- **What came back:** An async in-memory repository, event and booking
  services that reuse existing domain rules, a mock payment gateway, API routes
  with consistent JSON errors, curl examples, role-based Build 4 stories and
  API-level tests that start the real server on a free port.
- **What was wrong with it (or "nothing"), and what I changed:** The brief's
  required API list omitted the unpublish route even though Build 2's S04
  criteria require unpublishing through the API, so I included that route and
  documented it. The payment brief mentions a mock card, while the gateway rule
  says it must never receive a card number; the API therefore accepts only a
  boolean decline option. I kept the existing `maxPriceCents` query parameter
  name for compatibility and treat its value as whole kobo. I added an API
  assertion that a sold-out request does not change inventory. `npm test`
  passes all 39 tests.

## Build 5: SQLite and the overselling fix
**Name:** Moses Ajayi
- **What I asked:** Replace the server's in-memory persistence with SQLite,
  reproduce the last-seat race with 50 simultaneous bookings, fix it with an
  atomic database reservation, and document the Build 5 user outcome.
- **What came back:** A built-in `node:sqlite` connection and constrained
  schema, a SQLite repository behind the existing services, a one-time sample
  seed command, an overselling comparison script, a 50-request regression and
  persistence test, and role-based Build 5 stories.
- **What was wrong with it (or "nothing"), and what I changed:** The initial
  race reproduction showed 50 successful bookings against one seat while the
  stale in-memory inventory recorded one seat sold. The SQLite path now updates
  capacity conditionally and inserts the booking in one transaction; the
  cancellation path also releases seats and changes booking status together.
  The API creates temporary user rows because the new schema enforces user
  foreign keys before Build 7 accounts exist. On Node 22.13, `node:sqlite` is
  available without the experimental flag but is still marked experimental by
  Node. The full suite passes 41 tests, and the final demo reports 50/1 before
  the fix and 1/1 after it.

## Build 6: Frontend on mock data
**Name:** Moses Ajayi
- **What I asked:** Build a plain HTML, CSS, and browser JavaScript website to
  browse and filter events, view ticket tiers, hold tickets during checkout,
  and simulate successful or declined payment. Document the outcomes by role.
- **What came back:** A responsive discovery page, an event and ticket page,
  reusable DOM and money-formatting helpers, a mock data access layer, a
  ten-minute checkout countdown, and retryable mock payment outcomes.
- **What was wrong with it (or "nothing"), and what I changed:** The prompt
  called prices cents, but this project stores money as whole kobo, so the UI
  keeps all price values in kobo and formats them as Naira in one helper. The
  UI uses a mock four-digit code: `4000` declines and `4242` succeeds; it never
  sends payment details to a server. Build 6 deliberately uses local sample
  data, so bookings reset when the page reloads and are not stored in SQLite.

## Build 7: Login, roles, and a connected app
**Name:** Moses Ajayi
- **What I asked:** Add signup and login with salted password hashes and
  expiring HS256 tokens, protect API routes by account role and ownership,
  connect the website to the API, and add attendee and organizer pages.
- **What came back:** Built-in `scrypt` password handling, signed bearer token
  helpers, auth guards and endpoints, a user-table migration, organizer and
  attendee ownership checks, a fetch-based browser API, session handling,
  login, My Tickets, and Organizer Dashboard screens, plus auth and privacy
  tests.
- **What was wrong with it (or "nothing"), and what I changed:** Build 6 used
  mock bookings with a browser-only countdown. The connected event page starts
  its countdown when the API confirms a booking and calls the attendee-owned
  cancellation endpoint when the timer expires. The user table was created in
  Build 5 without account columns, so the connection now adds the Build 7
  columns and unique email index when opening an existing database. The API
  returns `NOT_FOUND` rather than `FORBIDDEN` for another attendee's booking so
  the reference cannot be used to discover that booking. No external packages
  or committed secrets were added; `AUTH_TOKEN_SECRET` is required at runtime.

## Build 7: Prompt 2: Draft editing and separate authentication screens
**Name:** Micheal Obebe
- **What I asked:** Let organizers edit draft event details and ticket tiers,
  and separate login and signup into dedicated browser pages.
- **What came back:** Owner-checked PATCH and PUT endpoints for draft events
  and tiers, organizer dashboard edit forms, a dedicated signup page, and login
  and signup navigation that preserves the requested next page.
- **What was wrong with it (or "nothing"), and what I changed:** The first
  login implementation rendered both forms on one page, and the organizer
  dashboard could only add tiers. I separated the pages and added draft-only
  edit behavior. Tier capacity updates are rejected when they would fall below
  already-sold inventory. No unresolved product rules remain.

## **Prompt 3:** Text-only auth page animation
  **Name:** Micheal Obebe
- **What I asked:** Add an image or video beside the login and signup pages,
  illustrating a person signing in or signing up to book tickets and securely
  manage an account. As an alternative, add a JavaScript text animation
  explaining the importance of using Ticketly. Then restore the login page to
  its original layout and use only JavaScript text animations.
- **What came back:** A first response proposed adding a right-side
  illustration to both auth pages. A later implementation restored the simple
  auth layouts and used JavaScript to cycle through rotating Ticketly benefit
  text for the login and signup pages.
- **What was wrong with it (or "nothing"), and what I changed:** The first
  visual-illustration implementation did not match the final request to keep
  only text and restore the original page. The later change added a
  JavaScript-only typing/rotating intro and removed the illustration elements.
  The login and signup pages were also subsequently restored to their original
  layouts, so no illustration or text-animation changes remain in the page
  markup or styles.

## Build 8: Refunds, waitlists, and expiry
**Name:** Moses Ajayi
- **What I asked:** Implement the Build 8 refund policy and paid cancellation,
  one-time seat release, FIFO waitlist offers with expiration, unpaid-hold
  maintenance, the attendee UI, tests, stories, and a debugging write-up.
- **What came back:** An injected clock and pure refund policy, atomic SQLite
  cancellation and expiry operations, persisted waitlist offers, a scheduled
  maintenance job, refund preview and waitlist endpoints, countdown UI, and
  regression tests for boundaries and handoffs. The seed script also restores
  the four Build 6 browse examples to an existing SQLite database.
- **What was wrong with it (or "nothing"), and what I changed:** Build 7 only
  cancelled pending bookings, so paid cancellation needed a separate
  `refunded` status and an atomic compare-and-set that releases inventory once.
  Existing databases also had a narrower booking status constraint; the
  connection now migrates those rows to the Build 8 schema. During review, a
  SQLite mapper and an async repository return shape were corrected before the
  final test run. Build 7 had replaced the four Build 6 browser-only examples
  with a one-event SQLite seed, so the seed script now adds the missing city
  samples idempotently while preserving existing events. No external packages
  or secrets were added.

## *Prompt 2:* Staff check-in QR code issue.
**Name:** Micheal Obebe
- **What I asked:** Diagnose why a staff member sees "Ticket code is invalid"
  when scanning or pasting an attendee ticket code. Fix the check-in flow so
  staff use the exact signed ticket token rather than confusing it with the
  visible booking reference.
- **What came back:** The paid-ticket screen showed the QR code and booking
  reference, but did not clearly display or expose the signed ticket token that
  the `/api/checkin` endpoint verifies. The check-in page also only trimmed the
  pasted code, while the QR scanner supplied the signed token directly.
- **What was wrong with it (or "nothing"), and what I changed:** The
  implementation was correct for QR verification but unclear for manual entry:
  the signed token and the `ET-...` booking reference are different values.
  I added the signed ticket code beneath each paid-ticket QR code, added a copy
  button, clarified the staff check-in label and instructions, and normalized
  pasted whitespace before sending the code to the API. The existing signed
  token verification and check-in tests did not need to be changed.

## *Prompt 3:* Expired events, no-show bookings, and forged QR tests
**Name:** Micheal Obebe
- **What I asked:** When an event date has passed, prevent attendees from
  booking or viewing the event as available, show the event as expired in
  lists, and replace "Cancel and request refund" with a red, non-clickable
  "No show" for paid past-event tickets. Diagnose and solve a failing staff
  forged-ticket test.
- **What came back:** An expiry helper for date-only and timestamp event dates,
  expired status in event summaries, API checks for booking, payment and paid
  cancellation, disabled expired-event controls, a red no-show label, a hardened
  forged-ticket fixture, and canonical Base64URL-signature validation.
- **What was wrong with it (or "nothing"), and what I changed:** The pure
  inventory and older search tests must remain reusable with historical fixture
  dates, so I kept the inventory domain compatible and enforced current-date
  expiry in the booking and event services and API instead. The forged-ticket
  assertion had modified the last Base64URL signature character; unused padding
  bits can make that character decode to the same signature bytes. I changed
  the test to alter a meaningful signature character and added canonical
  encoding validation so non-canonical signatures are rejected. All 60 tests
  pass.

## Build 9: QR check-in, CI, security, and demo-ready
**Name:** Moses Ajayi
- **What I asked:** Add private signed ticket QR codes, staff-only check-in,
  atomic duplicate-scan protection, security headers, IP rate limits, CI,
  security notes, Build 9 user stories, and a demo debugging story.
- **What came back:** A dedicated HMAC ticket-token key, a bundled QR encoder,
  staff check-in and camera/paste pages, a database migration for first-scan
  status and time, protective response headers, login/check-in rate limits,
  a Node 22 GitHub Actions workflow, and regression tests.
- **What was wrong with it (or "nothing"), and what I changed:** An early
  check-in approach that reads a booking and then writes its new status would
  let two simultaneous scans both pass. I moved admission into one conditional
  SQLite `UPDATE`; the losing scan then reads and reports the winning scan's
  timestamp. The Build 8 database also lacked a `checked_in` status and
  timestamp column, so I added a preserving migration. No real secrets or
  outside packages were added; the two signing secrets are separately required
  at runtime.


