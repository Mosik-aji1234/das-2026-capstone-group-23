# Build 3 architecture and booking states

## Application layers

```mermaid
flowchart TD
    Client[Browser or API client] --> Routes[HTTP routes and router]
    Routes --> Services[Application services]
    Services --> Domain[Domain rules]
    Services --> Repositories[Repositories]
    Services --> Libraries[External service adapters]
    Repositories --> Memory[In-memory data]
    Repositories --> SQLite[SQLite database]
```

- **Routes and router** translate HTTP methods, paths, parameters, and responses; they may call services, but may not contain booking rules or access data directly.
- **Services** coordinate a use case by calling domain rules and repositories; they may not depend on HTTP details or implement storage themselves.
- **Domain rules** define valid event and booking behavior; they may not perform I/O, access HTTP, or depend on repositories.
- **Repositories** read and write data; they may not decide business policy or call routes.
- **External service adapters** wrap services such as the mock payment gateway; they may not decide booking state transitions.

Build 4 provides routes, services, and a mock payment adapter. Build 5 adds a
SQLite repository with the same read and save operations as the in-memory
repository, plus atomic booking and cancellation operations. The conditional
inventory update and booking insert run in one database transaction, so
simultaneous requests cannot reserve the same final seat.

## Data model

```mermaid
erDiagram
    USERS ||--o{ BOOKINGS : makes
    EVENTS ||--o{ TICKET_TIERS : offers
    EVENTS ||--o{ BOOKINGS : receives
    TICKET_TIERS ||--o{ BOOKINGS : reserves

    USERS {
        string id
        string name
        string email
        string role
    }
    EVENTS {
        string id
        string organizer_id
        string title
        string city
        string venue
        string date
        string status
    }
    TICKET_TIERS {
        string id
        string event_id
        string name
        integer price_kobo
        integer capacity
        integer sold
    }
    BOOKINGS {
        string id
        string user_id
        string event_id
        string tier_id
        string reference
        integer quantity
        integer total_kobo
        string status
        string checked_in_at
    }
```

## Booking life cycle

```mermaid
stateDiagram-v2
    [*] --> pending
    pending --> paid
    pending --> cancelled
    paid --> checked_in
    paid --> refunded
    paid --> cancelled
    cancelled --> [*]
    refunded --> [*]
    checked_in --> [*]
```

`cancelled`, `refunded`, and `checked_in` are final states. The state machine in `src/domain/bookingStateMachine.js` is the source of truth for allowed moves.
