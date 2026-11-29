# Product requirements

## Problem

Small restaurants in Indian cities usually take bookings by phone or through apps like Zomato and EazyDiner. Phone bookings get lost, and the apps charge a commission and keep the guest's details. Many places have no website of their own, or only an Instagram page.

Saffron Table shows what a restaurant's own site with direct bookings looks like. It is a portfolio demo for a made-up restaurant in Bengaluru, built by Bhargav Angadi to show prospective clients.

## Users

- **Guests:** want to see the menu, photos, location and hours, and book a table quickly on their phone.
- **Restaurant owner or staff:** want booking requests in one place, a quick way to accept or decline them, and an email when one comes in.
- **Prospective clients of Bhargav:** try the live demo, including the admin, to judge whether they want one.

## Goals

- A guest can book a table in under a minute on a phone, by form or by chatting with the AI host.
- The restaurant never gets two bookings for the last table.
- The owner can answer a request in one tap.
- Pages load fast and rank well: static pages, real SEO metadata.
- The demo is honest: it says it's a demo, uses credited stock photos and never shows visitors' personal details.

## In scope

Home, menu, gallery, location and hours, booking form with validation, an AI host that books by chat (the guest adds their own details and always sends the request themselves; the AI never sees personal details), availability per time slot, guest and owner emails, password-protected admin with accept/decline, floating WhatsApp button, SEO (titles, sitemap, robots, Open Graph image, structured data).

## Not in scope

- Online ordering, delivery or payments
- A seat map or table assignment (capacity is counted per time slot)
- Guest accounts or a booking-history page for guests
- Several branches or several admin users with roles
- POS or reservation-platform integrations
- SMS or WhatsApp notifications sent by the system
- An AI host that changes or cancels bookings, or works outside the booking page
