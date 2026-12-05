# Build 4 API examples

Start the server with `npm start`. These examples use `curl` in a POSIX
shell. In PowerShell, use `curl.exe`. Replace each id/reference placeholder
with the value returned by the preceding request.

Until Build 7 adds accounts, write requests identify the caller with
`x-user-id`. The public event search does not require that header. Prices and
the `maxPriceCents` query value are whole kobo; no card number is sent to the
mock payment endpoint.

## 1. Organizer creates a draft event

```sh
curl -i -X POST http://localhost:3000/api/events \
  -H "Content-Type: application/json" \
  -H "x-user-id: organizer-1" \
  -d '{"title":"Lagos Tech Meetup","city":"Lagos","venue":"Civic Centre","date":"2027-03-20"}'
```

Copy the returned `event.id` as `EVENT_ID`.

## 2. Organizer adds a ticket tier

```sh
curl -i -X POST "http://localhost:3000/api/events/$EVENT_ID/tiers" \
  -H "Content-Type: application/json" \
  -H "x-user-id: organizer-1" \
  -d '{"name":"General","priceKobo":500000,"capacity":3}'
```

Copy the returned `tier.id` as `TIER_ID`.

## 3. Organizer publishes the event

```sh
curl -i -X POST "http://localhost:3000/api/events/$EVENT_ID/publish" \
  -H "x-user-id: organizer-1"
```

## 4. Visitor or attendee searches public events

```sh
curl -i "http://localhost:3000/api/events?q=tech&city=lagos&sortBy=date"
```

## 5. Attendee books tickets

```sh
curl -i -X POST http://localhost:3000/api/bookings \
  -H "Content-Type: application/json" \
  -H "x-user-id: attendee-1" \
  -d "{\"eventId\":\"$EVENT_ID\",\"tierId\":\"$TIER_ID\",\"quantity\":2}"
```

Copy the returned `booking.reference` as `BOOKING_REFERENCE`.

## 6. Attendee makes and cancels a second, unpaid booking

This uses the final seat, then cancellation releases it again:

```sh
curl -i -X POST http://localhost:3000/api/bookings \
  -H "Content-Type: application/json" \
  -H "x-user-id: attendee-1" \
  -d "{\"eventId\":\"$EVENT_ID\",\"tierId\":\"$TIER_ID\",\"quantity\":1}"
```

Copy its returned `booking.reference` as `UNPAID_REFERENCE`.

```sh
curl -i -X POST "http://localhost:3000/api/bookings/$UNPAID_REFERENCE/cancel" \
  -H "x-user-id: attendee-1"
```

## 7. Attendee pays with the successful mock outcome

The mock uses a boolean `decline` option instead of receiving card data.

```sh
curl -i -X POST "http://localhost:3000/api/bookings/$BOOKING_REFERENCE/pay" \
  -H "Content-Type: application/json" \
  -H "x-user-id: attendee-1" \
  -d '{"decline":false}'
```

## 8. Attendee retries after a declined mock payment

Create one more booking for the seat released above, then save its reference as
`RETRY_REFERENCE`. The first payment attempt declines and leaves it pending:

```sh
curl -i -X POST http://localhost:3000/api/bookings \
  -H "Content-Type: application/json" \
  -H "x-user-id: attendee-1" \
  -d "{\"eventId\":\"$EVENT_ID\",\"tierId\":\"$TIER_ID\",\"quantity\":1}"
```

```sh
curl -i -X POST "http://localhost:3000/api/bookings/$RETRY_REFERENCE/pay" \
  -H "Content-Type: application/json" \
  -H "x-user-id: attendee-1" \
  -d '{"decline":true}'
```

Retry with `{"decline":false}` and the same reference to confirm the booking.

## 9. Organizer unpublishes the event

```sh
curl -i -X POST "http://localhost:3000/api/events/$EVENT_ID/unpublish" \
  -H "x-user-id: organizer-1"
```

