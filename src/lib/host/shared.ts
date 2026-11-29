import type { BookingForm } from "@/lib/bookings/rules";

/**
 * Types and limits shared by the chat in the browser and the /api/host route.
 * Nothing secret lives here.
 */

/** One line of the chat as the browser keeps it. */
export type HostMessage = { role: "guest" | "host"; text: string };

/** Times the host offered as buttons under its reply. */
export type TimeOffer = { date: string; times: { time: string; fewLeft: boolean }[] };

/**
 * The booking details the AI host may see and fill in. Name, mobile and email
 * are left out on purpose: the guest types them into the booking card, and
 * they never reach the AI model (Gemini's free tier must not get personal data).
 */
export const hostFields = ["date", "time", "guests", "occasion", "notes"] as const;
export type HostField = (typeof hostFields)[number];
export type HostDraft = Pick<BookingForm, HostField>;
export const emptyHostDraft: HostDraft = { date: "", time: "", guests: "", occasion: "", notes: "" };

export type HostErrorCode = "off" | "invalid" | "rate_limited" | "busy" | "unavailable";

export type HostResponse =
  | { ok: true; reply: string; draft: HostDraft; offer: TimeOffer | null }
  | { ok: false; error: HostErrorCode; message: string };

export const hostChat = {
  /** Longest message a guest can send. */
  maxGuestChars: 500,
  /** Longest host reply the browser may send back as history. */
  maxHostChars: 1000,
  /** Messages of history sent with each request (the browser drops older ones). */
  maxMessages: 20,
} as const;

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

/**
 * Hides email addresses and phone numbers in chat text before it goes to the
 * AI model, in case a guest types them into the chat instead of the card.
 * A phone number is a run of 10 or more digits (spaces, dashes, dots and
 * brackets allowed between them), so dates and times are left alone.
 */
export function hidePersonalDetails(text: string): string {
  return text
    .replace(/[^\s@<>()[\]]+@[^\s@<>()[\]]+\.[a-z]{2,}/gi, "[email hidden]")
    .replace(/(?:\+|\()?\d[\d\s().-]{8,}\d/g, (match) =>
      match.replace(/\D/g, "").length >= 10 && !/\d{4}-\d{1,2}-\d{1,2}/.test(match) ? "[phone number hidden]" : match,
    );
}
