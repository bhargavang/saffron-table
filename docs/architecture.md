# Architecture

## Stack

Next.js 16 (App Router, Cache Components, Partial Prefetching), React 19, TypeScript, Tailwind CSS 4. Storage is PostgreSQL through postgres.js, or a JSON file when no database is set. Email goes through Resend's HTTP API, or to the server log. Hosted on Vercel.

## Routes

| Route | Rendering | Notes |
| --- | --- | --- |
| `/`, `/menu`, `/gallery`, `/book` | Static, prerendered at build | No database access while rendering |
| `/admin/login` | Static | Sign-in form (Server Action) |
| `/admin` | Partial prerender | Static shell; bookings stream in after the session check |
| `/api/availability` | Dynamic | Which times are open for a date and party size |
| `/sitemap.xml`, `/robots.txt`, `/opengraph-image` | Static | The OG image is generated at build time |

`src/proxy.ts` sends signed-out visitors from `/admin` to `/admin/login`.

## Main pieces

- `src/lib/site.ts`: restaurant details, opening hours and booking rules. Everything reads from here.
- `src/lib/bookings/rules.ts`, `dates.ts`: validation and time slots. They run in the browser for instant feedback and again on the server.
- `src/lib/bookings/service.ts`: the booking logic (availability, create, list, status, rate limits, demo data).
- `src/lib/bookings/store/`: the storage interface and its two backends (`file.ts`, `postgres.ts`), picked in `index.ts` by `DATABASE_URL`.
- `src/lib/email/`: templates and sending.
- `src/lib/admin-auth.ts`, `admin-session.ts`: password check and signed session cookies.
- `src/lib/privacy.ts`: hides visitors' details in the admin while the public demo password is in use.

## Booking flow

1. The form fetches `/api/availability` when the date or party size changes, to grey out full and past times.
2. On submit, the browser validates; the `requestBooking` Server Action validates again.
3. The service checks the visitor's rate limit, then the store checks capacity and saves the booking in one step (a per-slot lock in Postgres, a write queue in the file store).
4. The response goes back straight away. Emails are sent afterwards with `after()`, so a slow or failed email never loses a booking.

## Scaling

- Public pages are static and served from Vercel's CDN.
- Photos come straight from Unsplash's CDN at the size each screen needs (`src/lib/image-loader.ts`); the app server never handles image bytes.
- No state is kept in server memory: sessions are signed cookies, rate limits live in the database, and the capacity check is enforced by the database. Any number of server instances can run.
- Each instance keeps a small Postgres pool (`DATABASE_POOL_MAX`, default 5). For real traffic, use the pooled connection string from Neon or Supabase.
- The JSON file store is for local use and single-server setups only.
