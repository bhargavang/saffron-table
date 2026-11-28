# Agents

## AI agents in the product

**The booking host** (`/book`, "Chat with our host"). A guest chats in plain words; the host answers questions about the menu, hours and location, and fills in a booking card. The guest checks the card and presses "Send request" themselves.

- **Model:** Claude Haiku 5.5 (`claude-haiku-5-5`) through the Messages API with the official TypeScript SDK, effort `low` (thinking stays on, as the model's default), at most 1,024 output tokens per call and 4 calls per guest message. Haiku 5.5 has no server-side refusal fallback, so a decline gets a polite "I can only help with bookings and the menu" reply. Chosen over Claude Opus 5.5 to keep a public demo cheap (about 40 times less per message); for a client who wants stronger answers, change `HOST_MODEL` in `src/lib/host/turn.ts` and re-test.
- **Prompt:** `src/lib/host/prompt.ts`, built from `site.ts` and `menu.ts`. The long part never changes between requests, so it is cached; today's date and the coming week's dates follow it in a second block.
- **Tools** (`src/lib/host/tools.ts`): `check_availability` (read-only slot states), `offer_times` (time buttons under the reply), `update_booking` (fills the card, using the form's own checks). None of them saves a booking or reads other guests' bookings.
- **Loop:** `src/lib/host/turn.ts` runs the tools Claude asks for and sends earlier replies back unchanged, thinking blocks included.
- **Off switch:** without `ANTHROPIC_API_KEY` the page shows only the form.

To change what the host knows, edit `site.ts` or `menu.ts`; to change how it behaves, edit the prompt and run `npm test`, then try it against `scripts/fake-claude.mjs` and, before release, against the real API.

## Instructions for AI coding agents

- Read `AGENTS.md` first. This is Next.js 16 with Cache Components; check the bundled docs in `node_modules/next/dist/docs/` before using an API from memory.
- Restaurant details, hours and booking rules live in `src/lib/site.ts`; the menu in `src/lib/menu.ts`; photos in `src/lib/photos.ts`. Don't hard-code them elsewhere.
- Validation lives in `src/lib/bookings/rules.ts` and must keep running on the server. Never trust a browser-side check alone.
- Keep public pages static: don't read cookies, headers or the database while rendering them.
- Personal data: anything shown in `/admin` must go through `src/lib/privacy.ts` (`forDemoViewer` / `forOwner`).
- The AI host must never get a tool that saves, changes or reads bookings. Guests send requests themselves through `requestBooking`.
- Never log chat messages or booking-card contents; they hold guests' details.
- Before handing work back, run `npm test`, `npx tsc --noEmit`, `npm run lint` and `npm run build`.
- Tests must never write to the project's `.data/` folder; point `DATA_DIR` at a temp folder first.
- Ask before any commit, push or deploy. Commit as `Bhargav Angadi <119153710+bhargavang@users.noreply.github.com>`, with no AI co-author or "generated with" lines.
