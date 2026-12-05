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
