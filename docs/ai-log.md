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

## Prompt 2: Draft editing and separate authentication screens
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

## Prompt 3: Text-only auth page animation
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

### Prompt 4: Publish confirmation dialog
**Name:** Micheal Obebe
- **What I asked:** After an organizer clicks Publish, show a centered
  confirmation prompt over the dimmed dashboard and require a final publish
  click.
- **What came back:** The organizer dashboard opens a modal confirmation with
  the event title and a final Publish event action; canceling leaves the event
  as a draft.
- **What was wrong with it (or "nothing"), and what I changed:** Publishing
  originally happened on the first click. I added a confirmation step while
  keeping API errors visible in the dialog.

### Prompt 5: Keep checkout in the event page
**Name:** Micheal Obebe
- **What I asked:** Open checkout in a centered pop-up after Continue to
  checkout, and let attendees pay there rather than scrolling to a form below
  the event.
- **What came back:** The event page presents the hold summary, countdown, and
  payment form together in a modal dialog, with a way to return to the event
  while the hold is active.
- **What was wrong with it (or "nothing"), and what I changed:** A later browser
  check found that ticket reservation succeeded but checkout did not open
  because the UI queried a missing ticket-list link id. I added the id and made
  setup errors visible. The browser check then completed payment directly in
  the event dialog.

### Prompt 6: Validate mock payment codes
**Name:** Micheal Obebe
- **What I asked:** Make `4242` approve, `4000` decline, and reject every other
  code as invalid.
- **What came back:** Both checkout forms accept only those two codes, and the
  client rejects invalid input before sending a request. The API receives only
  the mock decline flag, never the entered code.
- **What was wrong with it (or "nothing"), and what I changed:** Previously,
  any four digits other than `4000` mapped to approval. I added exact code
  validation and a focused regression test.

## Prompt 7: Confirmation dialogs and event-page checkout
**Name:** Micheal Obebe
- **What I asked:** Add centered confirmation pop-ups for publish, unpublish,
  cancel, and check-in actions; dim and blur the page behind each prompt; keep
  payment in the event-page checkout instead of moving it to My Tickets; and
  move the ticket hold and payment form into a checkout pop-out. Treat `4242`
  as approval and `4000` as decline, while rejecting every other payment code.
- **What came back:** A reusable modal confirmation helper and the existing
  publish, unpublish, booking-cancellation, and staff check-in actions now use
  confirmation dialogs. The event page uses a checkout dialog for its ticket
  summary, hold timer, and mock card form. Sold-out waitlist actions also use
  confirmation before joining.
- **What was wrong with it (or "nothing"), and what I changed:** The first
  publish implementation performed the API action immediately, and some later
  actions still used browser-native or missing confirmations. I added modal
  final-action flows and a shared blur/dim backdrop style. Checkout setup later
  failed because a ticket-list link id was missing; I restored that id so
  reserving a tier opens the payment dialog directly. No delete operation was
  added because the existing app has no event-delete API or rule.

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

### Prompt 2: Confirm cancellation and waitlist actions
**Name:** Micheal Obebe
- **What I asked:** Use centered confirmation prompts for actions such as
  canceling a booking and joining a waitlist; a delete action was also mentioned.
- **What came back:** Cancellation and waitlist joining use confirmation
  dialogs, and the paid-booking cancellation dialog previews the refund.
- **What was wrong with it (or "nothing"), and what I changed:** The app has no
  event-delete endpoint or UI action, so delete behavior was not invented.
  Cancellation still uses the existing API and preserves the Build 8 refund
  policy.

### Prompt 3: Request a refund after payment
**Name:** Micheal Obebe
- **What I asked:** Follow the Build 8 guide and make the refund request
  available after a booking has been paid.
- **What came back:** Upcoming paid tickets now offer Cancel and request
  refund, show the policy quote before confirmation, and display the recorded
  refund amount after cancellation.
- **What was wrong with it (or "nothing"), and what I changed:** The refund
  preview and cancellation services already worked, but the My Tickets UI only
  showed the action for pending bookings. I enabled it for eligible paid
  bookings and tested the recorded refund amount in the attendee booking list.

## Prompt 5: Paid refund request and ticket dates
**Name:** Micheal Obebe
- **What I asked:** Make a paid booking offer "Cancel and request refund" after
  payment, preview the exact policy refund in a confirmation pop-up, show the
  refunded amount after cancellation, and display the event date and payment
  date on My Tickets.
- **What came back:** The ticket card now includes event-date and payment-date
  details, exposes refund cancellation for paid upcoming tickets, shows the
  refund preview before confirmation, and displays the persisted refund amount
  on refunded tickets. The API test list now also verifies returned event and
  payment dates plus a refunded booking.
- **What was wrong with it (or "nothing"), and what I changed:** The refund API,
  policy, atomic seat release, and refund preview already existed, but My
  Tickets restricted cancellation to pending bookings. I added paid tickets to
  the cancel/refund action condition and kept expired paid tickets as no-show
  records instead of allowing a refund.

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

### Prompt 2: Clarify staff QR check-in codes
**Name:** Micheal Obebe
- **What I asked:** Diagnose "Ticket code is invalid" reports and make it clear
  that staff must scan or paste the signed ticket token, not the booking
  reference.
- **What came back:** Paid tickets display the signed token below the QR, with
  a copy button; staff instructions distinguish it from the `ET-...` reference
  and pasted whitespace is normalized.
- **What was wrong with it (or "nothing"), and what I changed:** The QR
  verification itself was correct, but manual entry did not make the distinction
  clear. I clarified the UI without weakening signature verification.

### Prompt 3: Expired events and forged QR tests
**Name:** Micheal Obebe
- **What I asked:** Prevent booking or payment for past events, show expired
  events and no-show tickets, and fix a failing forged-ticket test.
- **What came back:** Expiry checks were added to event, booking, and payment
  flows, and past paid tickets show a no-show label. Forged-ticket validation
  and tests were hardened.
- **What was wrong with it (or "nothing"), and what I changed:** Historical
  domain/search fixtures must remain reusable, so current-date expiry is
  enforced in the event and booking services instead. The forged fixture had
  changed an unused Base64URL padding bit; I changed a meaningful signature
  character and reject non-canonical signatures.

### Prompt 4: Confirm staff check-in
**Name:** Micheal Obebe
- **What I asked:** Add the same final confirmation step to actions such as
  checking in a ticket.
- **What came back:** Staff confirm before the check-in request is sent.
- **What was wrong with it (or "nothing"), and what I changed:** Check-in is
  an admission action, so the confirmation precedes the existing atomic
  check-in API call.

### Prompt 5: Payment result, QR timing, and ticket dates
**Name:** Micheal Obebe
- **What I asked:** Show animated success, decline, and hold-expiry indicators;
  limit payment to three attempts; announce QR generation and show the signed
  QR after five seconds; use green, orange, and blinking red countdown states;
  return to the event page when the hold expires; and show event and payment
  dates on tickets.
- **What came back:** Checkout and My Tickets show the payment outcomes and QR,
  attempts are limited in the API and browser, the ten-minute countdown changes
  color by remaining time, and ticket records display event and payment dates.
- **What was wrong with it (or "nothing"), and what I changed:** The paid
  timestamp and payment-attempt count were not persisted. I added them with a
  preserving SQLite migration and verified direct event-page payment, delayed
  QR display, and ticket information. The expired hold shows a cancellation
  indicator and closes checkout to reveal the event page. All 61 tests passed.

## Prompt 6: Event checkout, payment feedback, and refunds
**Name:** Micheal Obebe
- **What I asked:** Keep payment on the event page in its checkout dialog; give
success and failure feedback; limit a booking to three payment attempts; show
the signed ticket QR after a five-second generation notice; color the ten-minute
hold countdown by urgency and return to the event page when it expires; show
event and payment dates on tickets; and make the Build 8 refund request
available after payment.

**What came back:** Event-page checkout now handles payment directly, shows
animated success, decline, and expiry indicators, and reveals the QR code with
a link to My Tickets. Payment attempts and payment timestamps are persisted.
The attendee's ticket list shows event, payment, and refund amounts, and paid
upcoming tickets can be cancelled with a refund preview before confirmation.

**What was wrong with it (or "nothing"), and what I changed:** The event page
reserved the ticket but did not open checkout because its setup looked up a
missing ticket-list link id. I added the id and made checkout setup errors
visible on the page. The refund API and preview already existed, but the My
Tickets action was restricted to pending bookings; I exposed it for paid,
upcoming bookings. Payment attempt limits are enforced by the API as well as
the browser, so a page reload cannot reset them. The payment code itself is
still never sent to or stored by the server. A browser smoke test completed
payment from the event dialog and displayed the QR; all 61 automated tests
passed.

## Prompt 7: Documentation and AI-log updates
**Name:** Micheal Obebe
- **What I asked:** Update the README, user stories, and AI log with the
  direct event-page payment flow, three-attempt limit, animated success and
  QR-generation feedback, countdown urgency colors, ticket dates, refund action,
  and a record of every prompt in the appropriate build.
- **What came back:** The README and user-story documentation now describe the
  mock payment codes, direct checkout dialog, QR delay, countdown colors,
  ticket dates, and refund preview. The AI log keeps the implementation mistakes
  and corrections intact while organizing prompt entries by build.
- **What was wrong with it (or "nothing"), and what I changed:** The payment
  and interface enhancements had been placed under a generic post-Build-9
  heading. I assigned Micheal Obebe's name to his prompt entries and moved the
  prompt details into the respective Build 7, Build 8, and Build 9 sections
  while preserving the existing prompt notes.

