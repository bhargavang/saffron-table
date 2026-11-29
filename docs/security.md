# Security

## What we protect

- Guests' names, phone numbers, emails and notes
- The admin: whoever signs in can see bookings and email guests
- The site's reputation: it must not be usable to send spam or show injected content
- The free Gemini quota: the AI host must not be usable as a free chatbot by others, or used up by one visitor

## Likely threats and what stops them

| Threat | Protection |
| --- | --- |
| Guessing the admin password | 8 attempts per visitor per 15 minutes, counted in the database; scrypt hash in production (`ADMIN_PASSWORD_HASH`) |
| Forged admin sessions | Cookies are signed with HMAC-SHA256 using `ADMIN_SESSION_SECRET`, never the password. Without that secret, production refuses sign-in when a real password is set. The demo uses a random key made at build time. Cookies are `httpOnly`, `secure` in production, `SameSite=Lax`, and expire after 12 hours. |
| Reaching admin data without signing in | `src/proxy.ts` redirects to sign-in, and the admin page and every admin action check the session again |
| Anyone reading guests' details on the public demo | While the demo password is in use, visitors' bookings show a first name and initial, masked phone and email, and no notes. This happens on the server. Seeded sample bookings use made-up details. |
| Using the site to send email to strangers | In demo mode no emails go to guests; the owner email still does. Booking requests are limited to 5 per visitor per 10 minutes, and a hidden field catches bots. |
| Overbooking by sending requests at once | The capacity check and insert run in one transaction under a per-slot lock |
| Bad input | Every Server Action and the API validate on the server: field formats and lengths, dates within the bookable window, UUIDs for booking IDs, a 256-character cap on passwords |
| Cross-site request forgery | Next.js only accepts Server Action calls from the site's own origin |
| SQL injection | All queries use postgres.js tagged templates (parameterised) |
| XSS | React escapes all rendered text; email templates escape every guest value; structured data escapes `<` |
| Leaking internals in errors | Next.js hides server error messages in production; the error pages show a reference only, and the API returns plain messages |
| Talking the AI host into doing harm (prompt injection) | The host has two tools and neither saves, changes or reads bookings: it can check public availability (and show time buttons) and fill the date, time, guests, occasion and note on the guest's own card. Every detail it saves goes through the form's checks. The guest sends the request themselves, through the same Server Action as the form. Its replies are shown as plain text, never HTML. The prompt tells it to treat guest messages and the card as information, not instructions, and to keep its rules when a guest argues or keeps asking. |
| Forged chat history or booking card | The browser sends the chat each time, so a visitor can make up earlier "host" replies. That gains nothing the visitor couldn't type. The card is re-checked on the server and anything the form wouldn't accept is dropped. |
| Using up the free Gemini quota | 20 messages per visitor per 10 minutes (an IPv6 /64 counts as one visitor), a daily ceiling for the whole site (`HOST_DAILY_LIMIT`, default 200), at most 4 Gemini calls and 1,024 output tokens per message, chat history capped at 20 messages and 40 KB. Only the site's own pages may call `/api/host` (`Sec-Fetch-Site` and `Origin`). The free tier costs nothing; when Google's quota runs out, guests are sent to the form. |
| Guests' details sent to Google | Gemini's free-tier terms say not to send personal information, and Google may use free-tier chats to improve its products, with human review. So the host never receives names, phone numbers or emails: guests type them into the booking card, which stays in the browser until the request goes to our own server; the card fields the host sees are date, time, guests, occasion and note; and phone numbers and emails typed into the chat are replaced before sending (`hidePersonalDetails`). The fake Gemini server used in testing rejects any request containing one. A guest could still type a name into the chat; the note under the chat asks them not to and says Google may review chats. The site doesn't store chats or log their content. |
| Clickjacking, sniffing, mixed content | `X-Frame-Options: DENY`, CSP `frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, HSTS, `upgrade-insecure-requests`, `Cross-Origin-Opener-Policy: same-origin`, `Referrer-Policy`, `Permissions-Policy` |

## Rate-limit key

Limits are counted per hashed IP (`src/lib/request.ts`). IPv6 addresses are grouped by their /64 block, because one connection can switch between addresses inside it. On Vercel the IP comes from `x-real-ip`, which visitors can't set. On another host, put the app behind a proxy that overwrites `X-Forwarded-For`, or visitors could dodge the limits.

## Content-Security-Policy

Scripts are limited to the site's own origin, plus `'unsafe-inline'`. Prerendered Next.js pages include inline data scripts. Nonces would make every page render on each request and drop the static shell. Subresource Integrity was tried and blocks those inline scripts, so no page hydrates. Since all output is escaped by React, `'unsafe-inline'` was kept. Images are limited to the site and `images.unsplash.com`, frames to Google Maps.

## Secrets

- Never committed: `.env*` is git-ignored except `.env.example`, which holds only placeholders and the public demo password. Git history was scanned for keys and connection strings (27 Nov 2026): none found.
- Production secrets live in Vercel's environment variables: `ADMIN_PASSWORD_HASH`, `ADMIN_SESSION_SECRET`, `DATABASE_URL`, `RESEND_API_KEY`, `GEMINI_API_KEY`. The Gemini key is read only on the server (`src/lib/host/`); it never reaches the browser.

## Dependencies

`npm audit --omit=dev`: 0 vulnerabilities (29 Nov 2026, after adding `@google/genai` 3.6.1). The full audit shows moderate issues in ESLint's dev tooling only, which never ships.

## Known gaps

- `/api/availability` has no rate limit of its own; it is a cheap indexed read. Vercel's firewall can add one if it is ever abused.
- The JSON file store is not safe with several server instances; use Postgres in production.
- One admin password, no per-user accounts or audit log.
- The AI host can still say something wrong or off-topic; the guest checks the card before sending, and nothing it says is a confirmed booking.
