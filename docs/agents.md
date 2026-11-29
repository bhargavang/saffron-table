# Agents

## AI agents in the product

**The booking host** (`/book`, "Chat with our host"). A guest chats in plain words; the host answers questions about the menu, hours and location, and fills in the date, time and party size on a booking card. The guest types their own name, mobile and email into the card (the AI never sees them) and presses "Send request" themselves.

- **Model:** Gemini 3.5 Flash-Lite (`gemini-3.5-flash-lite`) on the Gemini API's free tier, through Google's official `@google/genai` SDK (`models.generateContent` with function calling), at most 1,024 output tokens per call and 4 calls per guest message. `GEMINI_MODEL` switches the model without a code change. A blocked message gets a polite "I can only help with bookings and the menu" reply.
- **Prompt:** `src/lib/host/prompt.ts`, built from `site.ts` and `menu.ts`. The long part never changes between requests and comes first; today's date and the coming week's dates follow it.
- **Tools** (`src/lib/host/tools.ts`): `check_availability` (read-only slot states; with `around`, the nearest free times appear as buttons) and `update_booking` (date, time, guests, occasion and note only, using the form's own checks). Neither saves a booking, reads other guests' bookings or takes personal details.
- **Loop:** `src/lib/host/turn.ts` runs the tools Gemini asks for and sends the model's earlier turns back unchanged, thought signatures included. Phone numbers and emails in chat text are replaced with `[phone number hidden]` / `[email hidden]` before anything is sent.
- **Off switch:** without `GEMINI_API_KEY` the page shows only the form.

To change what the host knows, edit `site.ts` or `menu.ts`; to change how it behaves, edit the prompt and run `npm test`, then try it against `scripts/fake-gemini.mjs` and, before release, against the real API.

## Instructions for AI coding agents

- Read `AGENTS.md` first. This is Next.js 16 with Cache Components; check the bundled docs in `node_modules/next/dist/docs/` before using an API from memory.
- Restaurant details, hours and booking rules live in `src/lib/site.ts`; the menu in `src/lib/menu.ts`; photos in `src/lib/photos.ts`. Don't hard-code them elsewhere.
- Validation lives in `src/lib/bookings/rules.ts` and must keep running on the server. Never trust a browser-side check alone.
- Keep public pages static: don't read cookies, headers or the database while rendering them.
- Personal data: anything shown in `/admin` must go through `src/lib/privacy.ts` (`forDemoViewer` / `forOwner`).
- The AI host must never get a tool that saves, changes or reads bookings, or any personal details: Gemini's free tier must not receive them. Guests type those into the card and send requests themselves through `requestBooking`.
- Never log chat messages or booking-card contents; they hold guests' details.
- Before handing work back, run `npm test`, `npx tsc --noEmit`, `npm run lint` and `npm run build`.
- Tests must never write to the project's `.data/` folder; point `DATA_DIR` at a temp folder first.
- Ask before any commit, push or deploy. Commit as `Bhargav Angadi <119153710+bhargavang@users.noreply.github.com>`, with no AI co-author or "generated with" lines.
