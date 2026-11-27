# Testing

## Automated tests (Vitest)

```bash
npm test
```

| File | What it checks |
| --- | --- |
| `src/lib/privacy.test.ts` | Masking of email, phone and names; sample bookings shown in full; owner view untouched |
| `src/lib/admin-session.test.ts` | When the demo password applies; the session key is never the password; production refuses sign-in without `ADMIN_SESSION_SECRET`; tokens expire and can't be tampered with |
| `src/lib/bookings/store/store.test.ts` | The same checks against both storage backends: no overbooking when ten bookings arrive at once, declined bookings free their seats, rate-limit counting, demo data refresh leaves real bookings alone, the JSON file survives many writes at once |
| `src/lib/email/send.test.ts` | Console mode, Resend errors and the 10-second timeout |

The Postgres tests only run when a throwaway database is given:

```bash
TEST_DATABASE_URL=postgresql://user:pass@host:5432/test_db npm test
```

Locally, PGlite works as that database with no install beyond npm:

```bash
npx -p @electric-sql/pglite -p @electric-sql/pglite-socket pglite-server --db=memory:// --port=5434 --max-connections=8
TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5434/postgres npm test
```

PGlite runs one query at a time, so it proves the SQL and logic, not lock behaviour under real parallel load. That rests on Postgres advisory locks.

## Other checks before release

- `npx tsc --noEmit`, `npm run lint`, `npm run build`
- In Chrome at 375px and desktop: every page, the booking flow (empty submit, full slot, slow network, database down), admin in demo mode and with a real password
- Lighthouse mobile on Home, Menu, Book and Gallery. On 27 Nov 2026: Performance 100 / 100 / 100 / 92; Accessibility, Best Practices and SEO 100 on all four.

## Not covered yet

- No end-to-end browser tests in the repo (the browser checks above were done by hand).
- Server Actions aren't called directly in tests; their building blocks are.
