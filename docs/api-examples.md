# Authenticated API examples

Start the server with the `AUTH_TOKEN_SECRET` environment variable set. These
examples use `curl` in a POSIX shell; in PowerShell use `curl.exe`. Store the
token values in shell variables for the current local session and do not commit
them or place passwords or tokens in source files.

All protected requests use `Authorization: Bearer <token>`. Public event search
and event details do not require a token. Prices are whole kobo. The payment
endpoint receives only the mock `decline` flag, never card details.

## 1. Visitor creates an organizer account

```sh
curl -i -X POST http://localhost:3000/api/auth/signup \
  -H "Content-Type: application/json" \
  -d '{"email":"organizer@example.test","password":"course-demo-password","role":"organizer"}'
```

Copy the returned token into `ORGANIZER_TOKEN`. Create a separate attendee
account the same way with role `attendee`, then save its token as
`ATTENDEE_TOKEN`.

## 2. Organizer creates an event, adds a tier, and publishes it

```sh
curl -i -X POST http://localhost:3000/api/events \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ORGANIZER_TOKEN" \
  -d '{"title":"Lagos Tech Meetup","city":"Lagos","venue":"Civic Centre","date":"2027-03-20"}'
```

Copy the returned event id as `EVENT_ID`, then add a tier:

```sh
curl -i -X POST "http://localhost:3000/api/events/$EVENT_ID/tiers" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ORGANIZER_TOKEN" \
  -d '{"name":"General","priceKobo":500000,"capacity":30}'
```

```sh
curl -i -X POST "http://localhost:3000/api/events/$EVENT_ID/publish" \
  -H "Authorization: Bearer $ORGANIZER_TOKEN"
```

## 3. Visitor searches public events

```sh
curl -i "http://localhost:3000/api/events?q=tech&city=lagos&sortBy=date"
curl -i "http://localhost:3000/api/events/$EVENT_ID"
```

## 4. Attendee books, pays, and lists their own bookings

Copy the returned tier id as `TIER_ID`.

```sh
curl -i -X POST http://localhost:3000/api/bookings \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ATTENDEE_TOKEN" \
  -d "{\"eventId\":\"$EVENT_ID\",\"tierId\":\"$TIER_ID\",\"quantity\":2}"
```

Copy the returned booking reference as `BOOKING_REFERENCE`. The mock payment
does not receive or store a card number:

```sh
curl -i -X POST "http://localhost:3000/api/bookings/$BOOKING_REFERENCE/pay" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ATTENDEE_TOKEN" \
  -d '{"decline":false}'
```

```sh
curl -i http://localhost:3000/api/bookings \
  -H "Authorization: Bearer $ATTENDEE_TOKEN"
```

The attendee can only list or read their own bookings. An attempt to read
another attendee's reference returns `NOT_FOUND`.

## 5. Attendee previews a refund and cancels

Preview first; the amount is returned in whole kobo. Confirm cancellation only
after showing that amount to the attendee:

```sh
curl -i "http://localhost:3000/api/bookings/$BOOKING_REFERENCE/refund" \
  -H "Authorization: Bearer $ATTENDEE_TOKEN"
curl -i -X POST "http://localhost:3000/api/bookings/$BOOKING_REFERENCE/cancel" \
  -H "Authorization: Bearer $ATTENDEE_TOKEN"
```

The API applies the same policy during cancellation and releases the seats
once. Repeating cancellation returns `CONFLICT`.

## 6. Attendee joins a sold-out tier and accepts an offer

```sh
curl -i -X POST http://localhost:3000/api/waitlist \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ATTENDEE_TOKEN" \
  -d "{\"eventId\":\"$EVENT_ID\",\"tierId\":\"$TIER_ID\"}"
curl -i http://localhost:3000/api/waitlist/offers \
  -H "Authorization: Bearer $ATTENDEE_TOKEN"
```

When a seat is offered, copy its id as `OFFER_ID`. Offers hold the seat for five
minutes; accepting creates a pending booking with the usual ten-minute payment
hold:

```sh
curl -i -X POST "http://localhost:3000/api/waitlist/$OFFER_ID/accept" \
  -H "Authorization: Bearer $ATTENDEE_TOKEN"
```

## 7. Staff checks in a paid ticket

Create or sign in to an account with the `staff` role. Choose an event in the
check-in page and paste the signed token shown with the attendee's paid ticket,
or use the page's camera scanner:

```sh
curl -i -X POST http://localhost:3000/api/checkin \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $STAFF_TOKEN" \
  -d '{"eventId":"EVENT_ID","code":"SIGNED_TICKET_CODE"}'
```

The ticket code is signed with `TICKET_TOKEN_SECRET` and contains only the
booking reference and issue time. A repeated scan returns `DUPLICATE_SCAN`
with the original check-in time.
