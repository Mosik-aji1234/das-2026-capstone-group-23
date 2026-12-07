# Build 8 debugging exercise: duplicate seat release

## Reported symptom

After a paid booking was cancelled, the ticket count increased. Repeating the
cancel request could increase it again, making more seats appear available than
the organizer configured.

## Reproduction

1. Create a one-seat event and sell the seat.
2. Pay for the booking.
3. Cancel the paid booking, then send the same cancel request again.
4. Compare the booking status and `ticket_tiers.sold` after each request.

The regression test uses a controlled clock and checks that the first cancel
sets the booking to `refunded` and releases one seat. The second cancel returns
`CONFLICT`; inventory remains at zero and the mock refund gateway is called
only once.

## Root cause and fix

The earlier cancellation flow treated a status read and the seat update as
separate work. Two requests could both observe a cancellable booking before
either saved its new status. Build 8 uses a compare-and-set from the expected
status inside the same SQLite transaction that releases inventory. A request
that loses that status check cannot release seats. The in-memory repository
uses the same status guard for deterministic service tests.

## Regression checks

- `npm test` includes exact refund boundaries, repeated cancellation, FIFO
  waitlist offers and handoff after expiry, and unpaid booking expiry.
- The SQLite test retries the same cancellation and verifies the second call
  fails while `sold` remains zero.
- Manual browser check: cancel a paid booking and confirm the quoted refund;
  the My Tickets page should show it as refunded. Then open a sold-out event,
  join the waitlist, and accept an offer before its countdown ends.

## Debugging method used

Reproduce the symptom with one seat, inspect both the booking status and
inventory after every request, identify which operation is not atomic, write a
test that fails before the fix, and rerun that focused test plus the full suite.
