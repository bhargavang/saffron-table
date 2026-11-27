# Debugging

## Logs

Server logs (terminal locally, Vercel's Logs tab in production) use these prefixes:

| Prefix | Meaning |
| --- | --- |
| `[bookings] could not save a booking` | Storage failed; the guest was shown the phone/WhatsApp fallback |
| `[availability] store unavailable` | The availability check couldn't reach storage |
| `[admin] …` | Sign-in problems: rate-limit check failed, or `ADMIN_SESSION_SECRET` missing |
| `[email] could not send …` | Resend rejected or timed out; the booking itself was saved |
| `📧 Email (console mode, not sent)` | No `RESEND_API_KEY`; the email text follows, and locally an HTML copy is in `.data/outbox/` |

Error pages show a short reference (the error digest); search the logs for it.

## Common problems

**Sign-in says "The site owner needs to add ADMIN_SESSION_SECRET."**
A real password is set in production without a session secret. Add one (`openssl rand -base64 32`) and redeploy.

**Admin says "That password isn't right" with the demo password.**
`ADMIN_PASSWORD` or `ADMIN_PASSWORD_HASH` is set, so the demo password is switched off.

**Bookings disappear on the live demo.**
Expected without `DATABASE_URL`: Vercel's temporary storage is wiped between instances and deploys. Connect Postgres for real use.

**All times show as open even though some are full.**
The availability request failed (check the browser's network tab and `[availability]` logs). The server still refuses a full slot on submit.

**Emails don't arrive.**
Check `RESEND_API_KEY`. With the default `onboarding@resend.dev` sender, Resend only delivers to your own address. On the public demo, guests are never emailed by design.

**Photos are missing.**
Check that `images.unsplash.com` is reachable and allowed by the CSP in `next.config.ts`. Frames keep a tinted background when photos fail.

**`next dev` shows "Next.js encountered the unstable value Date.now()".**
With Cache Components, code that reads the clock or random values during render must come after `await connection()` (see `isAdmin()` in `src/lib/admin-auth.ts`).

**Pages look unresponsive in an automated or hidden browser tab.**
Background tabs throttle JavaScript, so hydration can take many seconds. Test in a visible tab or headless Chrome.

**Odd files like `index 2` or `routes.d 2.ts` appear.**
Folder sync (for example iCloud on the Desktop) is creating conflict copies. Remove them from `.next/` and keep git repos outside synced folders if possible.

## Inspecting data locally

- Bookings: `.data/bookings.json`
- Sent emails: `.data/outbox/*.html`
- Reset local data: delete `.data/`; sample bookings come back on the next request.
