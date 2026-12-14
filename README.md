# Event Ticketing and Booking Platform

Students of DSA group 23 capstone project for discovering events, publishing ticket tiers,
booking and paying for tickets, managing refunds and waitlists, and checking
attendees in with signed QR codes. The interface is called **Ticketly**.

This is a learning/demo application. Payments are simulated; the app does not
collect real card details or move real money.

## Project participants

Add the names of everyone contributing to the capstone. Include each person's
role or contribution if useful.

| Participant name | Role or contribution |
|---|---|
| Moses Ajayi | Lead (active) |
| Abdulhamid Salisu  | Co-lead (active) |
| Micheal Obebe  |  Co-lead (active)  |
| Ezeh Collins Chibuike | Partially active |
| Balikis Gbemi Balogun | partially active |
| Emmanuel Ezekulie | inactive |
| Akinntayo Temiloluwa | inactive |
| Akinola Stephen | inactive |
| Arogunjo Oluwalase David | inactive |
| Greatest George Evanson | inactive |
| ifeychukwu244 | inactive |
| Joshua Babarinde | inactive |
| Musa Oluwatimilehin Godspower | inactive |
| Oge Oluwaseun Israel | inactive |
| Oluwadamilola Abiodun | inactive |
| Oluwatobiloba Oreofe Akinnubi | inactive |
| Oluwayemi Confidence | inactive |
| Paul kijie odok | inactive |
| Popoola Oluwasoga | inactive |
| ronald19gometi | inactive |

## What the app does

The project supports four kinds of user journeys:

- **Visitor:** Browse published events, search by text, filter by city, date,
  price, and availability, and open event details without signing in.
- **Organizer:** Create and edit their own events, configure ticket tiers,
  set whole-kobo prices and capacity, and publish or unpublish events.
- **Attendee:** Create an account, book up to 10 tickets, complete a simulated
  payment, view and cancel bookings, preview eligible refunds, join a sold-out
  tier's waitlist, and accept a time-limited ticket offer.
- **Staff:** Select an event and scan or paste a paid ticket's QR code. A valid
  ticket can be checked in once; invalid, cancelled, refunded, wrong-event, or
  already-used tickets are rejected.

The browser talks to a built-in Node.js HTTP API. SQLite persists accounts,
events, ticket tiers, bookings, waitlist entries, and check-in timestamps across
server restarts. Database-backed booking and check-in operations protect the
last seat and prevent two simultaneous scans from admitting the same ticket.

## Technology and project rules

- **Runtime:** Node.js 22.13 or newer (the GitHub Actions workflow uses Node 22).
- **Server:** JavaScript ES modules and Node.js built-in modules, including
  `node:sqlite`.
- **Frontend:** Plain HTML, CSS, and JavaScript modules; no frontend framework.
- **Dependencies:** No outside npm packages are required.
- **Money:** Prices and refund amounts are whole numbers in kobo.
- **Payments:** Mock only. Never enter or store real payment-card details.
- **Secrets:** Login and ticket signing use separate environment secrets. Do
  not commit `.env` files, passwords, tokens, or secret values.

## Requirements

- Node.js 22.13 or newer, with `npm` available.
- A modern browser. Camera scanning also requires browser camera support and
  permission; pasting the ticket code is an alternative.
- GitHub access to run the repository's CI workflow after pushing a branch or
  opening a pull request.

Check your installed versions from the project folder:

```powershell
node --version
npm --version
```

No `npm install` is needed because the project has no external package
dependencies.

## Run locally (Windows PowerShell)

Open PowerShell in the repository folder. Generate two different random
secrets in that terminal session, seed the sample events, then start the app:

```powershell
$authBytes = New-Object byte[] 32
$randomSource = [System.Security.Cryptography.RandomNumberGenerator]::Create()
$randomSource.GetBytes($authBytes)
$env:AUTH_TOKEN_SECRET = [Convert]::ToBase64String($authBytes)

$ticketBytes = New-Object byte[] 32
$randomSource.GetBytes($ticketBytes)
$env:TICKET_TOKEN_SECRET = [Convert]::ToBase64String($ticketBytes)
$randomSource.Dispose()

npm run seed
npm start
```

Keep the terminal open while using the app. These environment values are only
set for that terminal session; they are not written to a file. Open
[`http://localhost:3000`](http://localhost:3000) in your browser. To stop the
server, press `Ctrl+C` in the terminal.

The server listens on port `3000` by default. To use another port, set it in
the same PowerShell session before starting the server, for example:

```powershell
$env:PORT = "4000"
npm start
```

Then open `http://localhost:4000`. The sample seed is idempotent: it adds
missing examples without replacing events already stored in the local database.
Runtime SQLite files are kept under `data/` and ignored by Git.

## Try the main flows

1. Run `npm run seed` and open the site to browse the published sample events.
2. Sign up as an **organizer** or sign in with one, create an event, add at
   least one ticket tier, and publish it.
3. Sign up separately as an **attendee**, open a published event, book tickets,
   and complete the mock payment. No card number is needed.
4. Open **My Tickets** to see the booking and, after payment, its signed QR
   code. Try refund preview/cancellation or join a waitlist when a tier is sold
   out.
5. Sign up or sign in as **staff**, then open
   [`http://localhost:3000/checkin.html`](http://localhost:3000/checkin.html).
   Select the event and scan the ticket with a camera or paste its code. Try a
   second scan to see duplicate detection.

Accounts and roles are checked by the API. Organizers can manage only their own
events, attendees can access only their own bookings, and check-in endpoints
require the staff role.

## Commands

Run these from the repository root:

| Command | Purpose |
|---|---|
| `npm start` | Start the website and API on port 3000 (or `PORT`). |
| `npm run seed` | Add missing published sample events to the local SQLite database. |
| `npm test` | Run the full automated test suite using Node's built-in test runner. |
| `npm run demo` | Run the Build 1 terminal domain demo. |
| `npm run benchmark` | Compare booking-reference lookup approaches. |
| `npm run oversell` | Demonstrate the last-seat overselling problem and its SQLite fix. |

The test suite covers domain rules, API and account access, refunds and
waitlists, expiry, SQLite persistence and concurrent booking, signed QR
validation, role checks, repeated and simultaneous scans, rate limits, and HTTP
security headers.

## Project layout

```text
public/       Browser pages, styles, and frontend JavaScript
src/
  config.js   Server configuration
  domain/     Business rules, validation, and booking state transitions
  db/         SQLite schema, connection, and migrations
  http/       HTTP app, routes, authorization guards, and security headers
  jobs/       Background maintenance for expired holds and waitlist offers
  lib/        Password/token helpers, clocks, rate limiting, and mock payments
  repositories/ Database and in-memory data access
  routes/     Authentication routes
  services/   Use cases joining domain rules and repository operations
scripts/      Seed data, demos, benchmark, and oversell demonstration
test/         Automated tests, including build-specific coverage
docs/         Build guides, user stories, architecture, API, and security notes
```

The app is organized in layers: HTTP routes call services; services coordinate
domain rules and repositories; repositories handle storage. See
[`docs/architecture.md`](docs/architecture.md) for the data model and booking
state diagram.

## Builds and project documentation

This capstone is delivered in nine weekly builds. Each guide describes its
scope, practice goals, and acceptance criteria:

- [Build 1](docs/build-1.md) — booking domain, inventory, waitlists, and lookup.
- [Build 2](docs/build-2.md) — event search/sorting rules and first tests.
- [Build 3](docs/build-3.md) — architecture, state machine, and server skeleton.
- [Build 4](docs/build-4.md) — REST API for event and booking actions.
- [Build 5](docs/build-5.md) — SQLite persistence and overselling prevention.
- [Build 6](docs/build-6.md) — browser event discovery and mock checkout.
- [Build 7](docs/build-7.md) — accounts, roles, and connected browser flows.
- [Build 8](docs/build-8.md) — refunds, waitlists, and expired booking holds.
- [Build 9](docs/build-9.md) — QR check-in, security, and continuous integration.

More references:

- [User stories and definition of done](docs/user-stories.md)
- [Milestones](docs/milestones.md)
- [API examples](docs/api-examples.md)
- [Security checklist](docs/security-checklist.md)
- [AI prompt and correction log](docs/ai-log.md)
- [Build 8 debugging exercise](docs/debugging-exercise.md)

## Security and known limits

- Set `AUTH_TOKEN_SECRET` and `TICKET_TOKEN_SECRET` to different random values
  of at least 32 bytes. Do not share or commit them. `.env.example` lists the
  names only; the app does not automatically load `.env` files.
- Ticket QR payloads contain a booking reference and issue time, not attendee
  names or email addresses. The signature prevents unnoticed editing.
- Login and check-in requests are rate-limited. The current limiter is held in
  server memory, so limits reset when the process restarts and are local to one
  server instance.
- Payment and refund results are simulated. This project is not a production
  payment service.
- Check-in camera access depends on browser/device support and permission. Use
  the paste option if camera scanning is unavailable.
- SQLite data is local to this checkout and is ignored by Git; back it up
  separately if you need to preserve it.

The security checklist is in [`docs/security-checklist.md`](docs/security-checklist.md).

## Continuous integration

The workflow in `.github/workflows/ci.yml` runs `npm test` with Node.js 22 on
every push and pull request. To contribute, work on a `build-N` branch, commit
your change, push it, and open a pull request into `main`. Do not push directly
to `main`.

## License and course use

This repository is a course capstone. Add a license only if the team or course
requires one and has agreed on its terms.
