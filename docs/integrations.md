# Integrations

| Service | Used for | If it's down or slow |
| --- | --- | --- |
| **PostgreSQL** (Neon or Supabase) | Bookings and rate limits, when `DATABASE_URL` is set | Public pages keep working (they're static). The availability check returns 503 and the form shows every time. Submitting shows "call us or WhatsApp us" with both buttons. The admin page says bookings can't be loaded. Connections give up after 8 s and queries after 10 s, so nothing hangs. Sign-in is refused, because the rate limit can't be checked. |
| **Resend** | Guest and owner emails, when `RESEND_API_KEY` is set | Emails are sent after the response, so bookings still go through. Each send gives up after 10 s and failures are logged as `[email] could not send …`. Nothing retries; the owner still sees every booking in the admin. Until a domain is verified, Resend only delivers to the account owner's own address. |
| **Unsplash image CDN** | All photos, resized per screen by Unsplash's CDN (`src/lib/image-loader.ts`) | Photo frames show their tinted background and the layout stays intact. Everything else works. |
| **Google Maps embed** | Map on the home page | The map area stays empty; the address and "Open in Google Maps" link still work. |
| **Google Fonts** | Fraunces and Inter (self-hosted at build by `next/font`); Fraunces is also fetched at build for the Open Graph image | Only affects the build. If the OG font can't be fetched, the image falls back to a default font. |
| **Gemini API** (Google, free tier) | The AI host on the booking page, when `GEMINI_API_KEY` is set | Each call gives up after 20 s and is retried once on a server error; a whole reply gives up after 45 s. Out of free quota (429) is not retried. Overloaded, slow, out of quota or unreachable: the chat says the host is busy, with "Try again" and "Use the form" (the form keeps what the host had filled in). Wrong key or model, or a rejected request: the chat says it isn't working and offers the form. Without a key the page shows only the form. Google doesn't publish free-tier limits (see aistudio.google.com/rate-limit), and on the free tier Google may use and have people review chats, so the host never receives names, phone numbers or emails. |
| **WhatsApp (wa.me links)** | Floating chat button and the fallback when booking fails | Plain links; nothing to fail on the site's side. |
| **Vercel** | Hosting, CDN, builds from GitHub | If Vercel is down, the site is down. Static pages are cached at the edge. |

## Tested

- Database down: checked against a stopped Postgres (PGlite) and an unreadable file store. Pages load, the API returns 503, the booking form shows the fallback and the admin explains.
- Photo CDN down: checked in Chrome with `images.unsplash.com` blocked.
- Email failures: unit tests for a Resend error and a timeout (`src/lib/email/send.test.ts`).
- Gemini out of quota, overloaded and blocking a message: checked against `scripts/fake-gemini.mjs` in a production build, plus unit tests for each API error (`src/app/api/host/route.test.ts`).
- Not yet tested against hosted Neon, Supabase, a real Resend key or the live Gemini API.
