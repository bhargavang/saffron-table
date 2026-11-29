# Plan

## Done

1. Project setup: layout, header, footer, hero (9 Nov 2026)
2. Home page with real photos, menu page, gallery with lightbox (11 Nov)
3. Booking form, availability, storage (file and Postgres), guest and owner emails (11 Nov)
4. Password-protected admin with accept and decline (11 Nov)
5. SEO: sitemap, robots, Open Graph image, structured data, 404 page (11 Nov)
6. README with real screenshots; public repo; live on Vercel (11 Nov)
7. Security review fixes: visitors' details hidden in the demo, session secret, rate-limit key (22 Nov)
8. Pre-launch inspection: input checks, error pages, reduced motion, photo fallbacks, tests, these docs (27 Nov)
9. AI host on the booking page: chat with Gemini (free tier), booking card where guests add their own details, form fallback, rate limits and a daily ceiling, tests with a fake Gemini server (29 Nov)

## Next

- Create a free Gemini API key in Google AI Studio, add it on Vercel as `GEMINI_API_KEY`, redeploy, and try a few real chats. Check the free daily limit at aistudio.google.com/rate-limit.
- Connect a Neon database on Vercel so live bookings persist.
- Verify a sending domain in Resend and turn on real emails (keep the demo in demo mode).
- Optional: a custom domain for the demo.
- Optional, from client conversations: let owners edit the menu from the admin, instead of editing `src/lib/menu.ts`.

## For a real client

Follow "Reusing it for a real restaurant" in the README: change `src/lib/site.ts` and the menu, swap the photos, set `demo.show` to `false`, then set `ADMIN_PASSWORD_HASH`, `ADMIN_SESSION_SECRET`, `DATABASE_URL` and the email settings.
