import "server-only";

import type Anthropic from "@anthropic-ai/sdk";

import { formatDate } from "@/lib/bookings/dates";
import { bookingFields, checkField, emptyForm, formatPhone, normalisePhone, type BookingField, type BookingForm } from "@/lib/bookings/rules";
import { getAvailability, type SlotState } from "@/lib/bookings/service";
import { formatTime, site } from "@/lib/site";

import { requiredDraftFields, type TimeOffer } from "./shared";

/**
 * The three things the host can do. None of them saves a booking: the guest
 * sends the request themselves from the booking card, through the same
 * validated path as the form. So a confused or manipulated model can, at
 * worst, fill the card with wrong details the guest can see.
 */

const dateProp = { type: "string", description: "Date as YYYY-MM-DD" };
const timeProp = { type: "string", description: "Time as HH:MM on the 24-hour clock, e.g. 19:30" };

export const hostTools: Anthropic.Beta.BetaTool[] = [
  {
    name: "check_availability",
    description:
      "Look up which booking times are free on a date for a party size. Call it before saying any time is free. Returns every booking time that day with its status: open, few_left, full or too_late.",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        date: dateProp,
        guests: { type: "integer", description: `Party size, 1 to ${site.booking.maxGuestsOnline}` },
      },
      required: ["date", "guests"],
      additionalProperties: false,
    },
  },
  {
    name: "offer_times",
    description:
      "Show the guest up to 4 times as buttons under your reply, so they can tap one. Only offer times check_availability returned as open or few_left.",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        date: dateProp,
        times: { type: "array", items: timeProp, description: "Up to 4 times" },
      },
      required: ["date", "times"],
      additionalProperties: false,
    },
  },
  {
    name: "update_booking",
    description:
      "Save details on the guest's booking card as soon as they give them. Send only the details that changed; an empty string clears an optional detail. Returns the card, any detail that was rejected and why, and what is still missing.",
    strict: true,
    input_schema: {
      type: "object",
      properties: {
        date: dateProp,
        time: timeProp,
        guests: { type: "integer", description: "Number of guests" },
        name: { type: "string", description: "Guest's full name" },
        phone: { type: "string", description: "Mobile number as the guest gave it" },
        email: { type: "string", description: "Email for the confirmation" },
        occasion: { type: "string", enum: [...site.booking.occasions, ""] },
        notes: { type: "string", description: "Short note for the kitchen, under 300 characters" },
      },
      required: [],
      additionalProperties: false,
    },
  },
];

/** What one host turn has changed so far: the card, and any time buttons to show. */
export type ToolState = { draft: BookingForm; offer: TimeOffer | null; now: Date };
export type ToolOutcome = { content: string; isError: boolean };

const ok = (data: unknown): ToolOutcome => ({ content: JSON.stringify(data), isError: false });
const fail = (message: string): ToolOutcome => ({ content: message, isError: true });

export async function runTool(name: string, input: unknown, state: ToolState): Promise<ToolOutcome> {
  try {
    switch (name) {
      case "check_availability":
        return await checkAvailability(asRecord(input), state);
      case "offer_times":
        return await offerTimes(asRecord(input), state);
      case "update_booking":
        return await updateBooking(asRecord(input), state);
      default:
        return fail(`There is no tool called ${name}.`);
    }
  } catch (error) {
    console.error("[host] tool failed", name, error);
    return fail(
      `The booking system isn't responding. Ask the guest to try again in a minute, or to call ${site.phone.display}.`,
    );
  }
}

const statusFor: Record<SlotState, string> = { open: "open", few: "few_left", full: "full", past: "too_late" };

async function checkAvailability(args: Record<string, unknown>, state: ToolState): Promise<ToolOutcome> {
  const date = typeof args.date === "string" ? args.date : "";
  const dateProblem = checkField("date", { ...emptyForm, date }, state.now);
  if (dateProblem) return fail(dateProblem);

  const guests = Number(args.guests);
  if (!Number.isInteger(guests) || guests < 1) return fail("Ask the guest how many people are coming.");
  if (guests > site.booking.maxGuestsOnline) {
    return fail(`Online bookings are for up to ${site.booking.maxGuestsOnline} guests. Ask them to call ${site.phone.display}.`);
  }

  const slots = await getAvailability(date, guests);
  return ok({
    date,
    day: formatDate(date, { long: true }),
    guests,
    times: slots.map((s) => ({ time: s.time, label: formatTime(s.time), service: s.service.toLowerCase(), status: statusFor[s.state] })),
  });
}

async function offerTimes(args: Record<string, unknown>, state: ToolState): Promise<ToolOutcome> {
  const date = typeof args.date === "string" ? args.date : "";
  const dateProblem = checkField("date", { ...emptyForm, date }, state.now);
  if (dateProblem) return fail(dateProblem);

  const asked = Array.isArray(args.times) ? args.times.filter((t): t is string => typeof t === "string").map(padTime) : [];
  const guests = Number(state.draft.guests) || 2;
  const slots = await getAvailability(date, guests);
  const bookable = new Map(slots.filter((s) => s.state === "open" || s.state === "few").map((s) => [s.time, s.state]));
  const shown = [...new Set(asked)].filter((t) => bookable.has(t)).sort().slice(0, 4);

  if (shown.length === 0) {
    return fail("None of those times can be booked. Check availability again and offer open times.");
  }
  state.offer = { date, times: shown.map((time) => ({ time, fewLeft: bookable.get(time) === "few" })) };
  const skipped = asked.filter((t) => !shown.includes(t));
  return ok({ shown: shown.map(formatTime), ...(skipped.length > 0 && { not_shown: skipped }) });
}

async function updateBooking(args: Record<string, unknown>, state: ToolState): Promise<ToolOutcome> {
  const before = state.draft;
  const next = { ...before };
  const changed = new Set<BookingField>();

  for (const field of bookingFields) {
    const raw = args[field];
    const value = typeof raw === "number" ? String(raw) : typeof raw === "string" ? raw : null;
    if (value === null) continue;
    next[field] = tidy(field, value);
    changed.add(field);
  }
  if (changed.size === 0) return fail("Send at least one detail to save.");

  const rejected: Partial<Record<BookingField, string>> = {};
  const reject = (field: BookingField, reason: string) => {
    rejected[field] = reason;
    // A detail the guest just gave goes back to what it was; one that a change
    // elsewhere made invalid (a time on a new date) is cleared.
    next[field] = changed.has(field) ? before[field] : "";
  };

  // bookingFields lists the date before the time, so the time is checked against the final date.
  for (const field of bookingFields) {
    const recheckTime = field === "time" && (changed.has("date") || changed.has("guests"));
    if ((!changed.has(field) && !recheckTime) || next[field] === "") continue;
    const problem = checkField(field, next, state.now);
    if (problem) reject(field, problem);
  }

  // The slot must still have room for the party.
  if (next.date && next.time && next.guests && !rejected.time && (changed.has("date") || changed.has("time") || changed.has("guests"))) {
    const slot = (await getAvailability(next.date, Number(next.guests))).find((s) => s.time === next.time);
    if (slot?.state === "full") reject("time", `${formatTime(next.time)} is full for ${next.guests} guests.`);
    if (slot?.state === "past") reject("time", "That time is too soon to book.");
  }

  state.draft = next;
  const missing = requiredDraftFields.filter((f) => !next[f]);
  return ok({
    card: Object.fromEntries(
      bookingFields.filter((f) => next[f]).map((f) => [f, f === "phone" ? formatPhone(next[f]) : next[f]]),
    ),
    ...(Object.keys(rejected).length > 0 && { rejected }),
    missing,
    ready_to_send: missing.length === 0,
  });
}

/** Puts a detail in the same shape the booking form would send. */
function tidy(field: BookingField, value: string): string {
  const v = value.trim();
  switch (field) {
    case "name":
      return v.replace(/\s+/g, " ");
    case "phone":
      return normalisePhone(v) ?? v;
    case "email":
      return v.toLowerCase();
    case "time":
      return padTime(v);
    default:
      return v;
  }
}

/** "8:00" → "08:00" */
function padTime(value: string): string {
  const m = value.trim().match(/^(\d{1,2}):(\d{2})$/);
  return m ? `${m[1].padStart(2, "0")}:${m[2]}` : value.trim();
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}
