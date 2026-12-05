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
