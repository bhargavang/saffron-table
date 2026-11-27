import type { Booking } from "./bookings/rules";

/**
 * While the public demo password is in use, anyone can open /admin, so real
 * guests' details are partly hidden there. These run on the server, so the
 * full values never reach the browser.
 */

/** rahul@gmail.com → r•••@gmail.com */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf("@");
  if (at < 1) return "•••";
  return `${email[0]}•••${email.slice(at)}`;
}

/** +919845012345 → +91 98••• •••45 */
export function maskPhone(phone: string): string {
  const indian = phone.match(/^\+91(\d{10})$/);
  if (indian) {
    const d = indian[1];
    return `+91 ${d.slice(0, 2)}••• •••${d.slice(-2)}`;
  }
  const digits = phone.replace(/\D/g, "");
  return digits.length > 4 ? `+${digits.slice(0, 2)}••••••${digits.slice(-2)}` : "•••";
}

/** Rahul Kumar Verma → Rahul V. */
export function shortName(name: string): string {
  const parts = name.trim().split(/\s+/);
  const first = parts[0] ?? "";
  const last = parts.length > 1 ? parts[parts.length - 1] : "";
  return last ? `${first} ${last[0]}.` : first;
}

export type AdminBooking = Booking & {
  /** Contact details were hidden for the demo, so don't link them. */
  masked: boolean;
};

/**
 * What a demo visitor may see of a booking. Seeded sample bookings use made-up
 * names and example.com addresses, so they stay in full. Bookings made by real
 * visitors are trimmed: short name, masked email and phone, no notes.
 */
export function forDemoViewer(booking: Booking): AdminBooking {
  if (booking.isDemo) return { ...booking, masked: false };
  return {
    ...booking,
    name: shortName(booking.name),
    email: maskEmail(booking.email),
    phone: maskPhone(booking.phone),
    notes: booking.notes ? "Hidden in the demo" : null,
    masked: true,
  };
}

export function forOwner(booking: Booking): AdminBooking {
  return { ...booking, masked: false };
}
