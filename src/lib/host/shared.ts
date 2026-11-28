import { emptyForm, type BookingForm } from "@/lib/bookings/rules";

/**
 * Types and limits shared by the chat in the browser and the /api/host route.
 * Nothing secret lives here.
 */

/** One line of the chat as the browser keeps it. */
export type HostMessage = { role: "guest" | "host"; text: string };

/** Times the host offered as buttons under its reply. */
export type TimeOffer = { date: string; times: { time: string; fewLeft: boolean }[] };

export type HostErrorCode = "off" | "invalid" | "rate_limited" | "busy" | "unavailable";

export type HostResponse =
  | { ok: true; reply: string; draft: BookingForm; offer: TimeOffer | null }
  | { ok: false; error: HostErrorCode; message: string };

export const hostChat = {
  /** Longest message a guest can send. */
  maxGuestChars: 500,
  /** Longest host reply the browser may send back as history. */
  maxHostChars: 1000,
  /** Messages of history sent with each request (the browser drops older ones). */
  maxMessages: 20,
} as const;

/** The booking card before the guest has said anything. Guests start empty, unlike the form. */
export const emptyDraft: BookingForm = { ...emptyForm, guests: "" };

/** Details a booking can't be sent without, in the order the card shows them. */
export const requiredDraftFields = ["date", "time", "guests", "name", "phone", "email"] as const;

/**
 * The history to send: the newest messages that fit, starting with a guest
 * message (the greeting and any older replies are only shown, never sent).
 */
export function historyToSend(messages: HostMessage[]): HostMessage[] {
  const recent = messages.slice(-hostChat.maxMessages);
  const firstGuest = recent.findIndex((m) => m.role === "guest");
  return firstGuest === -1 ? [] : recent.slice(firstGuest);
}
