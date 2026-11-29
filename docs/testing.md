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
| `src/lib/host/tools.test.ts` | The host's tools: no personal fields, slot statuses, the nearest free times shown as buttons, dates it can't book, big groups, details saved, personal details ignored, bad details rejected, a time cleared when a new date doesn't fit it, full times refused, storage failures |
| `src/lib/host/turn.test.ts` | Request checks (shape, roles, lengths, history size), the card re-checked on the server with personal fields dropped, phone numbers and emails hidden (dates and times left alone), the tool loop with a stand-in Gemini client: the model's turns sent back with their thought signatures, the static prompt first, no personal details in what's sent, `GEMINI_MODEL`, thinking left out of replies, blocked messages, a four-call limit, API errors passed up |
| `src/app/api/host/route.test.ts` | The endpoint: off without a key, other sites refused, JSON only, size limit, per-visitor and daily limits, rate-limit store down, Gemini out of quota, overloaded, timed out, unreachable, rejecting the key or missing the model, no API error text shown to guests |
| `src/lib/request.test.ts` | IPv6 addresses grouped by /64 for rate limits |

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

## The AI host against a fake Gemini

`scripts/fake-gemini.mjs` stands in for the Gemini API. It plays a scripted host and rejects any request the real API would (wrong model, no key header, missing system instruction or tools, function calls sent back without their thought signatures), and any request with an email address or phone number in it. On 29 Nov 2026 a production build ran against it:

- Booked by chat at 1440px and 390px: asked for a table, tapped a time, typed name, mobile and email into the card, sent the request; it was saved and the confirmation shown. Each chat message took two Gemini calls.
- A phone number and email typed into the chat were hidden before reaching the model, and the host asked for them in the card instead.
- Gemini out of quota (429, not retried), overloaded (503, retried once) and blocking a message: the chat showed the right message each time. Refusal, the form-only page without a key, and the floating WhatsApp button hidden while the chat is open were checked in the first round.
- Hostile requests with curl: another site (403), wrong origin (403), form-encoded (415), a 200 KB chunked body (413), a made-up "system" message (400), GET (405), and the 21st message in 10 minutes (429).

Not yet tested against the live Gemini API; do a few real chats after adding the key.

## Other checks before release

- `npx tsc --noEmit`, `npm run lint`, `npm run build`
- In Chrome at 375px and desktop: every page, the booking flow (empty submit, full slot, slow network, database down), admin in demo mode and with a real password
- Lighthouse mobile on Home, Menu, Book and Gallery. On 27 Nov 2026: Performance 100 / 100 / 100 / 92; Accessibility, Best Practices and SEO 100 on all four.

## Not covered yet

- No end-to-end browser tests in the repo (the browser checks above were done by hand).
- The host's answers from the real model aren't evaluated automatically; check a few conversations by hand after prompt changes.
- Server Actions aren't called directly in tests; their building blocks are.
