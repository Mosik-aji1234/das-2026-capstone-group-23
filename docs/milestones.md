# Project Milestones

The capstone is delivered in nine builds. Each build adds a working part of the
event ticketing platform and is checked before the team moves to the next one.
Use the linked build guide for the full requirements and acceptance criteria.

| Milestone | Project outcome | Completion checkpoint | Guide |
|---|---|---|---|
| **Build 1 — Booking domain** | Model events, ticket tiers, bookings, inventory, waitlists, and fast booking-reference lookup in the terminal. | The domain demo shows a sell-out, rejected booking, waitlist handoff, cancellation, and reference lookup; the benchmark compares `Map` and array lookup. | [Build 1](build-1.md) |
| **Build 2 — Search and tests** | Add event creation and publishing rules, event search/filter/sort, the user-story backlog, and automated tests. | Search and sorting preserve the original list, acceptance criteria are documented, and `npm test` passes. | [Build 2](build-2.md) |
| **Build 3 — Architecture and server** | Establish the layered design, booking state machine, and HTTP server with health and static-file routes. | Architecture and state diagrams are documented; state-transition and HTTP behavior tests pass. | [Build 3](build-3.md) |
| **Build 4 — REST API** | Expose organizer and attendee actions through an in-memory API, including mock payment. | API examples work, errors follow a consistent JSON shape, and API-level tests pass. | [Build 4](build-4.md) |
| **Build 5 — Persistent data** | Move storage to SQLite and protect ticket inventory from concurrent bookings. | Data survives a restart, and a 50-request last-seat test admits exactly one booking. | [Build 5](build-5.md) |
| **Build 6 — Event website** | Build the plain HTML/CSS/JavaScript event discovery, event details, booking, and simulated checkout pages. | Visitors can find events; attendees can book and pay in the browser; sold-out tiers and declined payments behave correctly. | [Build 6](build-6.md) |
| **Build 7 — Accounts and roles** | Add signup, login, password hashing, signed sessions, role checks, ownership rules, and API-connected pages. | An organizer can publish an event and an attendee can book it; cross-account and wrong-role access is rejected by tests. | [Build 7](build-7.md) |
| **Build 8 — Refunds and waitlists** | Add refund rules, paid-booking cancellation, FIFO waitlists with timed offers, and expiry for unpaid holds. | Boundary, repeat-cancellation, waitlist handoff, and expiry tests pass; the UI previews refunds and displays offers. | [Build 8](build-8.md) |
| **Build 9 — QR check-in and security** | Add signed ticket QR codes, staff check-in, atomic duplicate-scan protection, security headers, rate limits, and CI. | Forged, cancelled, wrong-role, duplicate, and simultaneous scans are covered; `npm test` passes and GitHub Actions runs it on pushes and pull requests. | [Build 9](build-9.md) |

## How the team completes a milestone

1. Read the build guide and its **Done when** list before starting work.
2. Work only on the current build, using a branch named `build-N`.
3. Implement the deliverables and document the role-based stories in
   [`user-stories.md`](user-stories.md).
4. Run the checks listed by that build. Record AI prompts and corrections in
   [`ai-log.md`](ai-log.md).
5. Commit with the build number and contributors' names, push the branch, and
   open a pull request into `main`. Merge after review and required checks pass.   

## Current project state

The project has implemented the Build 1–9 feature set. Build 9 is the current
capstone milestone; its CI workflow runs the automated test suite on branch
pushes and pull requests. Refer to the individual build guides for their exact
acceptance criteria and to the pull request history for merge status.Eventually only 2 people was active during the whole process the Lead and 1 other member out of 8 members that joined the group which was supposed to contain 20 members.
