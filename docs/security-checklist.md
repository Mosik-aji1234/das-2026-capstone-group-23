# Security checklist

- [ ] Keep `AUTH_TOKEN_SECRET` and `TICKET_TOKEN_SECRET` random, at least 32
  bytes, different from one another, and outside Git. `.env.example` contains
  blank names only; do not commit `.env`.
- [ ] Store account passwords as salted `scrypt` hashes. Check organizer,
  attendee, and staff roles on the server for every protected route.
- [ ] Sign ticket QR codes with HMAC-SHA256. The code contains only the booking
  reference and issue time; it contains no attendee name or email.
- [ ] Check event ownership and paid status before admission. Use the single
  conditional SQLite update so only the first scan can check a ticket in.
- [ ] Use parameterized SQL and whole-kobo integer amounts. Never accept or
  store real payment-card details in this mock-payment project.
- [ ] Apply CSP without inline scripts, `X-Content-Type-Options`, and
  `Referrer-Policy` on HTTP responses.
- [ ] Rate-limit login and check-in attempts by the connection's IP address.
- [ ] Run `npm test` locally and use the GitHub Actions check on every push and
  pull request.
