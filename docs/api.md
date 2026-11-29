# API

The site has two public HTTP endpoints and four Server Actions. Next.js checks that Server Action requests come from the same origin, which protects them from cross-site request forgery.

## `GET /api/availability`

Which times can be booked on a date for a party size. Public, read-only, never cached.

**Query:** `date` (`YYYY-MM-DD`, required), `guests` (1–10, default 2; values outside are clamped).

**200**

```json
{
  "date": "2026-11-28",
  "guests": 4,
  "slots": [
    { "time": "12:00", "service": "Lunch", "state": "open" },
    { "time": "20:00", "service": "Dinner", "state": "few" }
  ]
}
```

`state` is `open`, `few` (six seats or fewer left), `full` (not enough seats for this party) or `past` (too soon to book).

**Errors**

- `400 {"error": "Use ?date=YYYY-MM-DD"}`: missing or invalid date.
- `400 {"error": "Bookings open from today up to 60 days ahead"}`: date outside the bookable window.
- `503 {"error": "Availability is unavailable right now"}`: the database didn't answer. The form then shows every time and the server checks again on submit.

## `POST /api/host`

One reply from the AI host on the booking page. Public, never cached. Only accepts requests from the site's own pages (`Sec-Fetch-Site` and `Origin` are checked), JSON only, at most 40 KB.

**Request**

```json
{
  "messages": [{ "role": "guest", "text": "Table for 4 tomorrow around 8?" }],
  "draft": { "date": "", "time": "", "guests": "", "occasion": "", "notes": "" }
}
```

`messages` is the chat so far: 1–20 items, starting and ending with the guest; guest texts up to 500 characters, host texts up to 1,000. `draft` is the host's part of the booking card; any detail the booking form wouldn't accept is dropped, and so is anything else (the browser never sends the guest's name, mobile or email here). Phone numbers and emails typed into the chat are hidden before the text goes to Gemini.

**200**

```json
{
  "ok": true,
  "reply": "Lovely! These are free around 8 pm. Tap the one that suits you.",
  "draft": { "date": "2026-11-30", "time": "", "guests": "4", "occasion": "Birthday", "notes": "" },
  "offer": { "date": "2026-11-30", "times": [{ "time": "20:00", "fewLeft": false }] }
}
```

`offer` is null unless the host offered time buttons. Nothing is saved: the guest sends the card through `requestBooking`.

**Errors** (all `{ "ok": false, "error": code, "message": text for the guest }`)

- `400 invalid`: not the shape above. `403 invalid`: from another site. `413 invalid`: over 40 KB. `415 invalid`: not JSON.
- `429 rate_limited`: over 20 messages from one visitor in 10 minutes (an IPv6 /64 counts as one visitor).
- `503 busy`: Gemini is overloaded, slow (over 45 s) or out of free quota (its 429), or the site's daily message ceiling (`HOST_DAILY_LIMIT`, default 200) is reached.
- `503 unavailable`: the key or model name is wrong, Gemini rejected the request, or the rate-limit store is down.
- `503 off`: no `GEMINI_API_KEY`.

## Server Actions

| Action | Who can call it | Input | Result |
| --- | --- | --- | --- |
| `requestBooking` (`src/app/(site)/book/actions.ts`) | Anyone | Form fields: `date`, `time`, `guests`, `name`, `phone`, `email`, optional `occasion` and `notes`, hidden `hp_field` | `success` with the booking summary and `guestEmailed`, or `error` with a message, a `reason` (`full`, `rate_limited`, `unavailable`) and per-field errors |
| `login` (`src/app/admin/actions.ts`) | Anyone, 8 tries per visitor per 15 minutes | `password` | Sets the session cookie and redirects to `/admin`, or returns an `error` |
| `logout` | Anyone | – | Clears the cookie, redirects to `/admin/login` |
| `updateBookingStatus` | Signed-in admin only | `id` (UUID), `status` (`pending`, `confirmed`, `declined`) | `{ ok: true }` or `{ ok: false }`; emails the guest unless it's sample data or the demo |

Every action validates its input on the server. Booking requests are limited to 5 per visitor per 10 minutes; visitors are told to call instead.

## Other generated routes

`/sitemap.xml`, `/robots.txt` (keeps `/admin` and `/api/` out of search engines) and `/opengraph-image` (1200×630 PNG).
