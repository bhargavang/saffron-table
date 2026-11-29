# Design

## Look and feel

Warm and dark at the top, cream below, like a dimly lit dining room. Real food and interior photos do most of the work. Headings use a serif with character; body text stays plain and readable.

- **Fonts:** Fraunces for headings, Inter for everything else, both loaded through `next/font` (self-hosted at build time).
- **Signature shape:** the hero photo sits in an arched frame, a nod to jharokha windows.
- **Food marks:** the standard Indian green-dot (veg) and brown-triangle (non-veg) symbols, drawn in SVG (`src/components/VegMark.tsx`).

## Colour tokens

Defined in `src/app/globals.css` and used as Tailwind classes (`bg-cocoa`, `text-saffron`…).

| Token | Hex | Used for |
| --- | --- | --- |
| `cream` | `#fbf6ee` | Page background |
| `sand` | `#f2e8d8` | Cards, dividers, photo placeholders |
| `ink` | `#211a16` | Body text |
| `cocoa` / `cocoa-light` | `#241a15` / `#33251e` | Header, hero, footer, dark sections |
| `muted` | `#6e6057` | Secondary text |
| `saffron` / `saffron-dark` | `#eaa53f` / `#c98420` | Main buttons, highlights |
| `chili` | `#b8432c` | Eyebrow labels, errors, the booking banner |
| `leaf` | `#56733d` | Confirmed status, Accept button |

## Key screens

Screenshots are in `docs/screenshots/`.

- **Home:** hero with the thali photo, three highlights, signature dishes, kitchen story, gallery strip, map and hours, booking banner.
- **Menu:** sticky category bar, veg-only switch, dishes with prices and marks.
- **Gallery:** masonry grid and a full-screen viewer.
- **Book a table:** two tabs in the header, "Chat with our host" and "Use the form". The chat has the host's flower avatar, dark guest bubbles, tappable time buttons and a booking card on the right that ticks off the date, time and guests, has boxes for the guest's own name, mobile and email (never sent to the AI), and holds the Send button; on phones the card shrinks to a bar pinned under the header with an "Add details" button. The form: date buttons for the next six days plus a date picker, guest stepper, time slots grouped by lunch and dinner, details form, confirmation card (shared by both).
- **Admin:** stats for today, requests waiting and the next seven days; tabs; search; bookings grouped by day with Accept and Decline.

## Rules kept throughout

- Mobile first; every screen checked at 375px and desktop.
- Text contrast meets WCAG AA (Lighthouse accessibility is 100 on all public pages).
- Tap targets at least 24px; visible focus styles; a skip link.
- Animations are small and switched off for people who ask for reduced motion.
- If a photo fails to load, its frame keeps a tinted background so the layout stays intact.
