# Security

## What we protect

- Guests' names, phone numbers, emails and notes
- The admin: whoever signs in can see bookings and email guests
- The site's reputation: it must not be usable to send spam or show injected content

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
| Clickjacking, sniffing, mixed content | `X-Frame-Options: DENY`, CSP `frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, HSTS, `upgrade-insecure-requests`, `Cross-Origin-Opener-Policy: same-origin`, `Referrer-Policy`, `Permissions-Policy` |

## Rate-limit key

Limits are counted per hashed IP (`src/lib/request.ts`). On Vercel the IP comes from `x-real-ip`, which visitors can't set. On another host, put the app behind a proxy that overwrites `X-Forwarded-For`, or visitors could dodge the limits.

## Content-Security-Policy

Scripts are limited to the site's own origin, plus `'unsafe-inline'`. Prerendered Next.js pages include inline data scripts. Nonces would make every page render on each request and drop the static shell. Subresource Integrity was tried and blocks those inline scripts, so no page hydrates. Since all output is escaped by React, `'unsafe-inline'` was kept. Images are limited to the site and `images.unsplash.com`, frames to Google Maps.

## Secrets

- Never committed: `.env*` is git-ignored except `.env.example`, which holds only placeholders and the public demo password. Git history was scanned for keys and connection strings (27 Nov 2026): none found.
- Production secrets live in Vercel's environment variables: `ADMIN_PASSWORD_HASH`, `ADMIN_SESSION_SECRET`, `DATABASE_URL`, `RESEND_API_KEY`.

## Dependencies

`npm audit --omit=dev`: 0 vulnerabilities (27 Nov 2026). The full audit shows moderate issues in ESLint's dev tooling only, which never ships.

## Known gaps

- `/api/availability` has no rate limit of its own; it is a cheap indexed read. Vercel's firewall can add one if it is ever abused.
- The JSON file store is not safe with several server instances; use Postgres in production.
- One admin password, no per-user accounts or audit log.
