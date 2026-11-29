# Setup

## Run it locally

Node.js 20.9 or newer.

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open http://localhost:3000. Admin is at `/admin`, password `saffron-demo`. Bookings go to `.data/bookings.json`, and emails are printed in the terminal and saved in `.data/outbox/`.

To try a production build locally, run `npm run build && npm start`. With a real `ADMIN_PASSWORD` in `.env.local`, production mode also needs `ADMIN_SESSION_SECRET`, or sign-in is refused.

## Environment variables

All are optional locally. See `.env.example` for notes on each.

| Variable | Purpose |
| --- | --- |
| `ADMIN_PASSWORD` / `ADMIN_PASSWORD_HASH` | Admin password, plain (local) or scrypt hash (production). Without either, the public demo password is used while `demo.show` is on. |
| `ADMIN_SESSION_SECRET` | Signs admin sessions. Required in production once a real password is set. |
| `ADMIN_LOGIN_HINT` | Optional text under the sign-in form |
| `DATABASE_URL`, `DATABASE_POOL_MAX` | Postgres connection and pool size (default 5) |
| `RESEND_API_KEY`, `EMAIL_FROM`, `OWNER_EMAIL` | Real email sending and the owner's address |
| `SITE_URL` | Public address for the sitemap and email links (Vercel's production URL is used if unset) |
| `DATA_DIR` | Folder for the JSON file store (default `.data/`) |
| `GEMINI_API_KEY` | Turns on the AI host on `/book` (a free key from Google AI Studio). Without it the page shows only the form. |
| `GEMINI_MODEL` | Optional: a different Gemini model (default `gemini-3.5-flash-lite`) |
| `HOST_DAILY_LIMIT` | Chat messages the whole site can send in 24 hours (default 200) |

To try the AI host locally without a key or any cost, run the fake Gemini server in one terminal and the site in another:

```bash
node scripts/fake-gemini.mjs
GEMINI_API_KEY=test GOOGLE_GEMINI_BASE_URL=http://127.0.0.1:4010 npm run dev
```

`npm run hash-password -- "your-password"` prints an `ADMIN_PASSWORD_HASH` and a fresh `ADMIN_SESSION_SECRET`.

## Deploy to Vercel

1. Import the GitHub repo in Vercel (framework preset: Next.js, no build settings to change).
2. For real bookings, add a Neon or Supabase database and set `DATABASE_URL` to its pooled connection string. Tables are created on first use.
3. For a real restaurant: set `demo.show` to `false` in `src/lib/site.ts`, and set `ADMIN_PASSWORD_HASH`, `ADMIN_SESSION_SECRET`, `OWNER_EMAIL`, `RESEND_API_KEY` and `EMAIL_FROM`.
4. To turn on the AI host, create a free API key at aistudio.google.com, add it as `GEMINI_API_KEY`, and redeploy: the booking page is built ahead of time, so it only picks up the key on the next build. Check the free daily limit for the model at aistudio.google.com/rate-limit.
5. Every push to `main` deploys automatically.

The current demo runs with no variables at all: demo mode, file storage in Vercel's temporary folder, and emails printed to the logs.
