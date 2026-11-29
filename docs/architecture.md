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
| `/api/host` | Dynamic | One reply from the AI host (Gemini API) |
| `/sitemap.xml`, `/robots.txt`, `/opengraph-image` | Static | The OG image is generated at build time |

`src/proxy.ts` sends signed-out visitors from `/admin` to `/admin/login`.

## Main pieces

- `src/lib/site.ts`: restaurant details, opening hours and booking rules. Everything reads from here.
- `src/lib/bookings/rules.ts`, `dates.ts`: validation and time slots. They run in the browser for instant feedback and again on the server.
- `src/lib/bookings/service.ts`: the booking logic (availability, create, list, status, rate limits, demo data).
- `src/lib/bookings/store/`: the storage interface and its two backends (`file.ts`, `postgres.ts`), picked in `index.ts` by `DATABASE_URL`.
- `src/lib/email/`: templates and sending.
- `src/lib/host/`: the AI host: prompt, tools, the tool loop and request checks. `src/app/(site)/book/HostChat.tsx` is the chat and booking card; `BookingPanel.tsx` switches between chat and form.
- `src/lib/admin-auth.ts`, `admin-session.ts`: password check and signed session cookies.
- `src/lib/privacy.ts`: hides visitors' details in the admin while the public demo password is in use.

## Booking flow

1. The form fetches `/api/availability` when the date or party size changes, to grey out full and past times.
2. On submit, the browser validates; the `requestBooking` Server Action validates again.
3. The service checks the visitor's rate limit, then the store checks capacity and saves the booking in one step (a per-slot lock in Postgres, a write queue in the file store).
4. The response goes back straight away. Emails are sent afterwards with `after()`, so a slow or failed email never loses a booking.

## Chat booking flow

1. The browser keeps the chat and the booking card, and sends the chat and the host's part of the card (date, time, guests, occasion, note) with each message to `POST /api/host`. The guest's name, mobile and email stay in the browser until the request is sent. The server keeps nothing between messages.
2. The route checks the origin, size and shape, then two rate limits (per visitor, and a daily ceiling for the whole site).
3. `runHostTurn` hides phone numbers and emails in the chat, calls Gemini with the prompt and two tools, runs the tools it asks for (at most four calls), and returns the reply, the updated card and any time buttons.
4. When the card is complete, the guest presses "Send request". That calls the same `requestBooking` Server Action as the form, so the same validation, capacity check, rate limit and emails apply.

## Scaling

- Public pages are static and served from Vercel's CDN.
- Photos come straight from Unsplash's CDN at the size each screen needs (`src/lib/image-loader.ts`); the app server never handles image bytes.
- No state is kept in server memory: sessions are signed cookies, rate limits live in the database, and the capacity check is enforced by the database. Any number of server instances can run.
- Each instance keeps a small Postgres pool (`DATABASE_POOL_MAX`, default 5). For real traffic, use the pooled connection string from Neon or Supabase.
- The JSON file store is for local use and single-server setups only.
- The AI host is stateless too: each message carries the whole chat (capped at 20 messages), and its rate limits live in the same table as the others.
