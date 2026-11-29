# Features

| Feature | Status |
| --- | --- |
| Home page: photo hero, highlights, signature dishes, kitchen story, gallery strip, map and hours, booking banner | Done |
| Menu with categories, prices, veg/non-veg marks, spicy and signature tags, veg-only switch | Done |
| Gallery with full-screen viewer and photographer credits | Done |
| Location: Google Maps embed, opening hours, phone, directions link | Done |
| Floating WhatsApp button | Done |
| Booking form: date, guests, time, name, phone, email, occasion, notes, with validation | Done |
| Availability per time slot (full and past slots disabled) | Done |
| AI host: book by chatting, menu and hours questions, time buttons, a booking card where the guest adds their own details and sends, form fallback | Done (tested with a fake Gemini server; not yet against the live API) |
| Capacity guard that holds under simultaneous requests | Done (tested on the file store and on Postgres via PGlite) |
| Guest emails (request received, confirmed, declined) and owner email | Done (tested in console mode; not yet with a real Resend key) |
| Admin: sign-in, stats, tabs, search, accept/decline | Done |
| Demo mode: public demo password, visitors' details hidden, no guest emails | Done |
| SEO: titles, descriptions, canonical URLs, sitemap, robots, Open Graph image, structured data | Done |
| Friendly 404 and error pages | Done |
| Postgres storage | Done (tested on PGlite; not yet on hosted Neon or Supabase) |
| Owner can edit the menu without code | Not started |
| Online ordering, payments, SMS | Out of scope |
