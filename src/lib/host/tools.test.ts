import { beforeEach, describe, expect, it, vi } from "vitest";

import { slotsFor } from "@/lib/bookings/dates";
import type { SlotAvailability, SlotState } from "@/lib/bookings/service";

import { emptyDraft } from "./shared";
import { runTool, type ToolState } from "./tools";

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

function state(draft: Partial<typeof emptyDraft> = {}): ToolState {
  return { draft: { ...emptyDraft, ...draft }, offer: null, now };
}

const parse = (content: string) => JSON.parse(content);

beforeEach(() => {
  availability.mockReset();
  availability.mockImplementation(async (date) => slots(date));
});

describe("check_availability", () => {
  it("lists every time with its status", async () => {
    availability.mockResolvedValueOnce(slots(MONDAY, { "20:00": "few", "20:30": "full", "12:00": "past" }));
    const out = await runTool("check_availability", { date: MONDAY, guests: 4 }, state());
    expect(out.isError).toBe(false);
    const data = parse(out.content);
    expect(data.day).toBe("Monday, 30 November 2026");
    const byTime = Object.fromEntries(data.times.map((t: { time: string; status: string }) => [t.time, t.status]));
    expect(byTime["19:00"]).toBe("open");
    expect(byTime["20:00"]).toBe("few_left");
    expect(byTime["20:30"]).toBe("full");
    expect(byTime["12:00"]).toBe("too_late");
    expect(availability).toHaveBeenCalledWith(MONDAY, 4);
  });

  it("explains dates it can't book", async () => {
    expect((await runTool("check_availability", { date: "2026-11-01", guests: 2 }, state())).content).toMatch(/already passed/);
    expect((await runTool("check_availability", { date: "30/11/2026", guests: 2 }, state())).content).toMatch(/doesn't look right/);
    expect((await runTool("check_availability", { date: "2027-06-01", guests: 2 }, state())).content).toMatch(/60 days ahead/);
    expect(availability).not.toHaveBeenCalled();
  });

  it("sends big groups to the phone", async () => {
    const out = await runTool("check_availability", { date: MONDAY, guests: 11 }, state());
    expect(out.isError).toBe(true);
    expect(out.content).toMatch(/call/);
  });
});

describe("offer_times", () => {
  it("shows only times that can be booked, at most four, in order", async () => {
    availability.mockResolvedValueOnce(slots(MONDAY, { "20:00": "few", "21:00": "full" }));
    const s = state({ guests: "4" });
    const out = await runTool(
      "offer_times",
      { date: MONDAY, times: ["21:30", "19:00", "8:00", "20:00", "21:00", "19:30", "20:30", "03:00"] },
      s,
    );
    expect(out.isError).toBe(false);
    expect(s.offer).toEqual({
      date: MONDAY,
      times: [
        { time: "19:00", fewLeft: false },
        { time: "19:30", fewLeft: false },
        { time: "20:00", fewLeft: true },
        { time: "20:30", fewLeft: false },
      ],
    });
    expect(availability).toHaveBeenCalledWith(MONDAY, 4);
  });

  it("shows nothing when none of the times are free", async () => {
    availability.mockResolvedValueOnce(slots(MONDAY, { "20:00": "full" }));
    const s = state();
    const out = await runTool("offer_times", { date: MONDAY, times: ["20:00", "02:00"] }, s);
    expect(out.isError).toBe(true);
    expect(s.offer).toBeNull();
  });
});

describe("update_booking", () => {
  it("saves details in the form's format and says what's missing", async () => {
    const s = state();
    const out = await runTool(
      "update_booking",
      { date: MONDAY, guests: 4, name: "  Kiran   Desai ", phone: "098765 43210", email: "Kiran.D@Example.com" },
      s,
    );
    expect(s.draft).toMatchObject({ date: MONDAY, guests: "4", name: "Kiran Desai", phone: "+919876543210", email: "kiran.d@example.com" });
    const data = parse(out.content);
    expect(data.missing).toEqual(["time"]);
    expect(data.ready_to_send).toBe(false);
    expect(data.card.phone).toBe("+91 98765 43210");
  });

  it("rejects a bad detail and keeps the one before", async () => {
    const s = state({ email: "kiran@example.com" });
    const out = await runTool("update_booking", { email: "kiran@", name: "Kiran" }, s);
    expect(s.draft.email).toBe("kiran@example.com");
    expect(s.draft.name).toBe("Kiran");
    expect(parse(out.content).rejected.email).toMatch(/doesn't look right/);
  });

  it("clears a time that no longer fits a new date", async () => {
    // 10:30 pm is a Friday time; Mondays close earlier.
    const s = state({ date: FRIDAY, time: "22:30", guests: "2" });
    const out = await runTool("update_booking", { date: MONDAY }, s);
    expect(s.draft.date).toBe(MONDAY);
    expect(s.draft.time).toBe("");
    expect(parse(out.content).rejected.time).toBeTruthy();
  });

  it("won't put a full time on the card", async () => {
    availability.mockResolvedValueOnce(slots(MONDAY, { "20:00": "full" }));
    const s = state({ date: MONDAY, guests: "6", time: "19:30" });
    const out = await runTool("update_booking", { time: "20:00" }, s);
    expect(s.draft.time).toBe("19:30");
    expect(parse(out.content).rejected.time).toMatch(/full for 6 guests/);
  });

  it("is ready once every required detail is in", async () => {
    const s = state({ date: MONDAY, time: "20:00", guests: "4", name: "Kiran Desai", phone: "+919876543210" });
    const out = await runTool("update_booking", { email: "kiran@example.com", occasion: "Birthday" }, s);
    expect(parse(out.content)).toMatchObject({ missing: [], ready_to_send: true });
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
    expect(out).toEqual({ content: "There is no tool called delete_everything.", isError: true });
  });

  it("turns a storage failure into a message for the host", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    availability.mockRejectedValueOnce(new Error("db down"));
    const out = await runTool("check_availability", { date: MONDAY, guests: 2 }, state());
    expect(out.isError).toBe(true);
    expect(out.content).toMatch(/isn't responding/);
  });
});
