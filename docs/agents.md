# Agents

## AI agents in the product

None. Saffron Table has no chatbot or AI features.

## Instructions for AI coding agents

- Read `AGENTS.md` first. This is Next.js 16 with Cache Components; check the bundled docs in `node_modules/next/dist/docs/` before using an API from memory.
- Restaurant details, hours and booking rules live in `src/lib/site.ts`; the menu in `src/lib/menu.ts`; photos in `src/lib/photos.ts`. Don't hard-code them elsewhere.
- Validation lives in `src/lib/bookings/rules.ts` and must keep running on the server. Never trust a browser-side check alone.
- Keep public pages static: don't read cookies, headers or the database while rendering them.
- Personal data: anything shown in `/admin` must go through `src/lib/privacy.ts` (`forDemoViewer` / `forOwner`).
- Before handing work back, run `npm test`, `npx tsc --noEmit`, `npm run lint` and `npm run build`.
- Tests must never write to the project's `.data/` folder; point `DATA_DIR` at a temp folder first.
- Ask before any commit, push or deploy. Commit as `Bhargav Angadi <119153710+bhargavang@users.noreply.github.com>`, with no AI co-author or "generated with" lines.
