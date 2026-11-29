import { beforeEach, describe, expect, it, vi } from "vitest";

import { slotsFor } from "@/lib/bookings/dates";
import type { SlotAvailability, SlotState } from "@/lib/bookings/service";

import { emptyHostDraft, type HostDraft } from "./shared";
import { hostTools, runTool, type ToolState } from "./tools";

vi.mock("@/lib/bookings/service", () => ({ getAvailability: vi.fn() }));
const { getAvailability } = await import("@/lib/bookings/service");
const availability = vi.mocked(getAvailability);

// Sunday 29 Nov 2026, 12:00 in Bengaluru.
const now = new Date("2026-11-29T06:30:00Z");
const MONDAY = "2026-11-30";
const FRIDAY = "2026-12-04";

/** Every slot on a date, open unless listed. */
function slots(date: string, states: Record<string, SlotState> = {}): SlotAvailability[] {
  return slotsFor(date).map((s) => ({ ...s, state: states[s.time] ?? "open" }));
}

function state(draft: Partial<HostDraft> = {}): ToolState {
  return { draft: { ...emptyHostDraft, ...draft }, offer: null, now };
}

beforeEach(() => {
  availability.mockReset();
  availability.mockImplementation(async (date) => slots(date));
});

describe("tool definitions", () => {
  it("never ask the model for personal details", () => {
    const inputs = hostTools.flatMap((t) => Object.keys((t.parametersJsonSchema as { properties: object }).properties));
    expect(inputs.sort()).toEqual(["around", "date", "date", "guests", "guests", "notes", "occasion", "time"]);
  });
});

describe("check_availability", () => {
  it("lists every time with its status", async () => {
    availability.mockResolvedValueOnce(slots(MONDAY, { "20:00": "few", "20:30": "full", "12:00": "past" }));
    const out = await runTool("check_availability", { date: MONDAY, guests: 4 }, state());
    expect(out.isError).toBe(false);
    expect(out.result.day).toBe("Monday, 30 November 2026");
    const byTime = Object.fromEntries((out.result.times as { time: string; status: string }[]).map((t) => [t.time, t.status]));
    expect(byTime["19:00"]).toBe("open");
    expect(byTime["20:00"]).toBe("few_left");
    expect(byTime["20:30"]).toBe("full");
    expect(byTime["12:00"]).toBe("too_late");
    expect(availability).toHaveBeenCalledWith(MONDAY, 4);
  });

  it("shows the nearest free times as buttons when given a time", async () => {
    availability.mockResolvedValueOnce(slots(MONDAY, { "20:00": "full", "19:30": "few" }));
    const s = state();
    const out = await runTool("check_availability", { date: MONDAY, guests: 4, around: "20:00" }, s);
    // 8 pm is full, so the four closest free times around it, in order.
    expect(s.offer).toEqual({
      date: MONDAY,
      times: [
        { time: "19:00", fewLeft: false },
        { time: "19:30", fewLeft: true },
        { time: "20:30", fewLeft: false },
        { time: "21:00", fewLeft: false },
      ],
    });
    expect(out.result.shown_as_buttons).toEqual(["7 pm", "7:30 pm", "8:30 pm", "9 pm"]);
  });

  it("shows no buttons without a time, or when nothing is free", async () => {
    const s = state();
    await runTool("check_availability", { date: MONDAY, guests: 2 }, s);
    expect(s.offer).toBeNull();
    availability.mockResolvedValueOnce(slots(MONDAY).map((x) => ({ ...x, state: "full" as const })));
    await runTool("check_availability", { date: MONDAY, guests: 2, around: "20:00" }, s);
    expect(s.offer).toBeNull();
  });

  it("explains dates it can't book", async () => {
    expect((await runTool("check_availability", { date: "2026-11-01", guests: 2 }, state())).result.error).toMatch(/already passed/);
    expect((await runTool("check_availability", { date: "30/11/2026", guests: 2 }, state())).result.error).toMatch(/doesn't look right/);
    expect((await runTool("check_availability", { date: "2027-06-01", guests: 2 }, state())).result.error).toMatch(/60 days ahead/);
    expect(availability).not.toHaveBeenCalled();
  });

  it("sends big groups to the phone", async () => {
    const out = await runTool("check_availability", { date: MONDAY, guests: 11 }, state());
    expect(out.isError).toBe(true);
    expect(out.result.error).toMatch(/call/);
  });
});

describe("update_booking", () => {
  it("saves details and says what's missing", async () => {
    const s = state();
    const out = await runTool("update_booking", { date: MONDAY, guests: 4, occasion: "Birthday" }, s);
    expect(s.draft).toEqual({ date: MONDAY, time: "", guests: "4", occasion: "Birthday", notes: "" });
    expect(out.result.missing).toEqual(["time"]);
  });

  it("ignores personal details even if the model sends them", async () => {
    const s = state();
    await runTool("update_booking", { guests: 2, name: "Kiran", phone: "9876543210", email: "k@example.com" }, s);
    expect(s.draft).toEqual({ ...emptyHostDraft, guests: "2" });
  });

  it("rejects a bad detail and keeps the one before", async () => {
    const s = state({ guests: "4" });
    const out = await runTool("update_booking", { guests: 40, occasion: "Birthday" }, s);
    expect(s.draft.guests).toBe("4");
    expect(s.draft.occasion).toBe("Birthday");
    expect((out.result.rejected as Record<string, string>).guests).toMatch(/call us/);
  });

  it("clears a time that no longer fits a new date", async () => {
    // 10:30 pm is a Friday time; Mondays close earlier.
    const s = state({ date: FRIDAY, time: "22:30", guests: "2" });
    const out = await runTool("update_booking", { date: MONDAY }, s);
    expect(s.draft.date).toBe(MONDAY);
    expect(s.draft.time).toBe("");
    expect((out.result.rejected as Record<string, string>).time).toBeTruthy();
  });

  it("won't put a full time on the card", async () => {
    availability.mockResolvedValueOnce(slots(MONDAY, { "20:00": "full" }));
    const s = state({ date: MONDAY, guests: "6", time: "19:30" });
    const out = await runTool("update_booking", { time: "20:00" }, s);
    expect(s.draft.time).toBe("19:30");
    expect((out.result.rejected as Record<string, string>).time).toMatch(/full for 6 guests/);
  });

  it("tells the host to send the guest to the card once date, time and guests are in", async () => {
    const s = state({ date: MONDAY, guests: "4" });
    const out = await runTool("update_booking", { time: "20:00" }, s);
    expect(s.draft.time).toBe("20:00");
    expect(out.result.missing).toEqual([]);
    expect(out.result.next_step).toMatch(/name, mobile and email on the booking card/);
  });

  it("clears an optional detail with an empty string", async () => {
    const s = state({ occasion: "Birthday" });
    await runTool("update_booking", { occasion: "" }, s);
    expect(s.draft.occasion).toBe("");
  });

  it("refuses an empty update", async () => {
    expect((await runTool("update_booking", {}, state())).isError).toBe(true);
    expect((await runTool("update_booking", "nonsense", state())).isError).toBe(true);
  });
});

describe("runTool", () => {
  it("answers unknown tools with an error", async () => {
    const out = await runTool("delete_everything", {}, state());
    expect(out).toEqual({ result: { error: "There is no tool called delete_everything." }, isError: true });
  });

  it("turns a storage failure into a message for the host", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    availability.mockRejectedValueOnce(new Error("db down"));
    const out = await runTool("check_availability", { date: MONDAY, guests: 2 }, state());
    expect(out.isError).toBe(true);
    expect(out.result.error).toMatch(/isn't responding/);
  });
});
