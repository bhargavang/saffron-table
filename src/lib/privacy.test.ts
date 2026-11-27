import { describe, expect, it } from "vitest";

import type { Booking } from "./bookings/rules";
import { forDemoViewer, forOwner, maskEmail, maskPhone, shortName } from "./privacy";

const booking: Booking = {
  id: "b1",
  ref: "ST-ABCDE",
  name: "Rahul Kumar Verma",
  phone: "+919845012310",
  email: "rahul.verma@gmail.com",
  date: "2026-11-25",
  time: "20:00",
  guests: 4,
  occasion: "Birthday",
  notes: "Allergic to peanuts",
  status: "pending",
  createdAt: "2026-11-22T10:00:00.000Z",
  updatedAt: "2026-11-22T10:00:00.000Z",
  isDemo: false,
};

describe("masking", () => {
  it("keeps only the first letter of an email's name part", () => {
    expect(maskEmail("rahul.verma@gmail.com")).toBe("r•••@gmail.com");
    expect(maskEmail("not-an-email")).toBe("•••");
  });

  it("hides the middle of a phone number", () => {
    expect(maskPhone("+919845012310")).toBe("+91 98••• •••10");
    expect(maskPhone("+14155552671")).toBe("+14••••••71");
  });

  it("shortens a name to first name and last initial", () => {
    expect(shortName("Rahul Kumar Verma")).toBe("Rahul V.");
    expect(shortName("Madonna")).toBe("Madonna");
  });
});

describe("forDemoViewer", () => {
  it("trims a real visitor's booking", () => {
    const shown = forDemoViewer(booking);
    expect(shown).toMatchObject({
      name: "Rahul V.",
      email: "r•••@gmail.com",
      phone: "+91 98••• •••10",
      notes: "Hidden in the demo",
      masked: true,
    });
    // Nothing else changes, so the admin still works.
    expect(shown).toMatchObject({ id: "b1", ref: "ST-ABCDE", date: "2026-11-25", guests: 4, status: "pending" });
  });

  it("shows seeded sample bookings in full", () => {
    const sample = { ...booking, isDemo: true };
    expect(forDemoViewer(sample)).toEqual({ ...sample, masked: false });
  });

  it("never masks for the owner", () => {
    expect(forOwner(booking)).toEqual({ ...booking, masked: false });
  });
});
