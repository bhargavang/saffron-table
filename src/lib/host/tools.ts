import "server-only";

import type { FunctionDeclaration } from "@google/genai";

import { formatDate, toMinutes } from "@/lib/bookings/dates";
import { checkField, emptyForm, type BookingField } from "@/lib/bookings/rules";
import { getAvailability, type SlotState } from "@/lib/bookings/service";
import { formatTime, site } from "@/lib/site";

import { hostFields, type HostDraft, type HostField, type TimeOffer } from "./shared";

/**
 * The two things the host can do. Neither saves a booking or sees personal
 * details: the guest adds those on the booking card and sends the request
 * themselves, through the same validated path as the form. So a confused or
 * manipulated model can, at worst, put a wrong date or time on a card the
 * guest can see.
 */

const dateProp = { type: "string", description: "Date as YYYY-MM-DD" };
const timeProp = { type: "string", description: "Time as HH:MM on the 24-hour clock, e.g. 19:30" };

export const hostTools: FunctionDeclaration[] = [
  {
    name: "check_availability",
    description:
      "Look up which booking times are free on a date for a party size. Call it before saying any time is free. Returns every booking time that day with its status: open, few_left, full or too_late. Pass the time the guest asked for as `around` to show the nearest free times as buttons the guest can tap.",
    parametersJsonSchema: {
      type: "object",
      properties: {
        date: dateProp,
        guests: { type: "integer", description: `Party size, 1 to ${site.booking.maxGuestsOnline}` },
        around: { ...timeProp, description: "Optional. The time the guest would like, as HH:MM" },
      },
      required: ["date", "guests"],
      additionalProperties: false,
    },
  },
  {
    name: "update_booking",
    description:
      "Save details on the guest's booking card as soon as they give them. Send only the details that changed; an empty string clears an optional detail. Returns the card, any detail that was rejected and why, and what is still missing.",
    parametersJsonSchema: {
      type: "object",
      properties: {
        date: dateProp,
        time: timeProp,
        guests: { type: "integer", description: "Number of guests" },
        occasion: { type: "string", enum: [...site.booking.occasions, ""] },
        notes: { type: "string", description: "Short note for the kitchen, under 300 characters, without names" },
      },
      additionalProperties: false,
    },
  },
];

/** What one host turn has changed so far: the card, and any time buttons to show. */
export type ToolState = { draft: HostDraft; offer: TimeOffer | null; now: Date };
export type ToolOutcome = { result: Record<string, unknown>; isError: boolean };

const ok = (result: Record<string, unknown>): ToolOutcome => ({ result, isError: false });
const fail = (message: string): ToolOutcome => ({ result: { error: message }, isError: true });

export async function runTool(name: string | undefined, input: unknown, state: ToolState): Promise<ToolOutcome> {
  try {
    switch (name) {
      case "check_availability":
        return await checkAvailability(asRecord(input), state);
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

/** How many time buttons to show at most. */
const MAX_BUTTONS = 4;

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
  const result: Record<string, unknown> = {
    date,
    day: formatDate(date, { long: true }),
    guests,
    times: slots.map((s) => ({ time: s.time, label: formatTime(s.time), service: s.service.toLowerCase(), status: statusFor[s.state] })),
  };

  // Show the free times nearest to the one the guest asked for as buttons.
  const around = typeof args.around === "string" ? padTime(args.around) : "";
  if (/^\d{2}:\d{2}$/.test(around)) {
    const wanted = toMinutes(around);
    const nearest = slots
      .filter((s) => s.state === "open" || s.state === "few")
      .sort((a, b) => Math.abs(toMinutes(a.time) - wanted) - Math.abs(toMinutes(b.time) - wanted))
      .slice(0, MAX_BUTTONS)
      .sort((a, b) => a.time.localeCompare(b.time));
    if (nearest.length > 0) {
      state.offer = { date, times: nearest.map((s) => ({ time: s.time, fewLeft: s.state === "few" })) };
      result.shown_as_buttons = nearest.map((s) => formatTime(s.time));
    }
  }
  return ok(result);
}

async function updateBooking(args: Record<string, unknown>, state: ToolState): Promise<ToolOutcome> {
  const before = state.draft;
  const next = { ...before };
  const changed = new Set<HostField>();

  for (const field of hostFields) {
    const raw = args[field];
    const value = typeof raw === "number" ? String(raw) : typeof raw === "string" ? raw : null;
    if (value === null) continue;
    next[field] = field === "time" ? padTime(value) : value.trim();
    changed.add(field);
  }
  if (changed.size === 0) return fail("Send at least one detail to save.");

  const rejected: Partial<Record<HostField, string>> = {};
  const reject = (field: HostField, reason: string) => {
    rejected[field] = reason;
    // A detail the guest just gave goes back to what it was; one that a change
    // elsewhere made invalid (a time on a new date) is cleared.
    next[field] = changed.has(field) ? before[field] : "";
  };

  // hostFields lists the date before the time, so the time is checked against the final date.
  for (const field of hostFields) {
    const recheckTime = field === "time" && changed.has("date");
    if ((!changed.has(field) && !recheckTime) || next[field] === "") continue;
    const problem = checkField(field as BookingField, { ...emptyForm, ...next }, state.now);
    if (problem) reject(field, problem);
  }

  // The slot must still have room for the party.
  if (next.date && next.time && next.guests && !rejected.time && (changed.has("date") || changed.has("time") || changed.has("guests"))) {
    const slot = (await getAvailability(next.date, Number(next.guests))).find((s) => s.time === next.time);
    if (slot?.state === "full") reject("time", `${formatTime(next.time)} is full for ${next.guests} guests.`);
    if (slot?.state === "past") reject("time", "That time is too soon to book.");
  }

  state.draft = next;
  const missing = (["date", "time", "guests"] as const).filter((f) => !next[f]);
  return ok({
    card: Object.fromEntries(hostFields.filter((f) => next[f]).map((f) => [f, next[f]])),
    ...(Object.keys(rejected).length > 0 && { rejected }),
    missing,
    next_step:
      missing.length === 0
        ? "Ask the guest to add their name, mobile and email on the booking card and press Send request."
        : `Still needed: ${missing.join(", ")}.`,
  });
}

/** "8:00" → "08:00" */
function padTime(value: string): string {
  const m = value.trim().match(/^(\d{1,2}):(\d{2})$/);
  return m ? `${m[1].padStart(2, "0")}:${m[2]}` : value.trim();
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}
