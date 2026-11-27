import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import type { Booking } from "../rules";
import { createFileStore } from "./file";
import { createPostgresStore } from "./postgres";
import type { BookingStore } from "./types";

let counter = 0;
function booking(overrides: Partial<Booking> = {}): Booking {
  counter += 1;
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    ref: `ST-T${String(counter).padStart(4, "0")}`,
    name: `Test Guest ${counter}`,
    phone: "+919845000000",
    email: `guest${counter}@example.com`,
    date: "2030-01-10",
    time: "20:00",
    guests: 4,
    occasion: null,
    notes: null,
    status: "pending",
    createdAt: now,
    updatedAt: now,
    isDemo: false,
    ...overrides,
  };
}

/** The same checks for every storage backend. */
function storeContract(name: string, getStore: () => BookingStore) {
  describe(name, () => {
    it("never overbooks a slot, even with requests arriving together", async () => {
      const store = getStore();
      const date = "2030-01-11";
      // 24 seats, ten tables of 4 at once: exactly six can fit.
      const results = await Promise.all(
        Array.from({ length: 10 }, () => store.create(booking({ date }), 24)),
      );
      expect(results.filter((r) => r === "created")).toHaveLength(6);
      expect(results.filter((r) => r === "full")).toHaveLength(4);
      expect((await store.seatsTaken(date))["20:00"]).toBe(24);
    });

    it("frees seats when a booking is declined", async () => {
      const store = getStore();
      const date = "2030-01-12";
      const first = booking({ date, guests: 20 });
      expect(await store.create(first, 24)).toBe("created");
      expect(await store.create(booking({ date, guests: 6 }), 24)).toBe("full");
      const declined = await store.updateStatus(first.id, "declined", new Date().toISOString());
      expect(declined?.status).toBe("declined");
      expect(await store.create(booking({ date, guests: 6 }), 24)).toBe("created");
    });

    it("returns null when updating a booking that doesn't exist", async () => {
      const store = getStore();
      expect(await store.updateStatus(crypto.randomUUID(), "confirmed", new Date().toISOString())).toBeNull();
    });

    it("counts rate-limit hits per key", async () => {
      const store = getStore();
      const key = `test:${crypto.randomUUID()}`;
      const counts = await Promise.all(Array.from({ length: 5 }, () => store.hit(key, 60)));
      expect(Math.max(...counts)).toBe(5);
      expect(await store.hit(`${key}:other`, 60)).toBe(1);
    });

    it("replaces stale demo bookings but never touches real ones", async () => {
      const store = getStore();
      const real = booking({ date: "2030-02-01" });
      await store.create(real, 24);
      await store.refreshDemo("2030-03-01", () => [booking({ date: "2030-03-05", isDemo: true })]);
      await store.refreshDemo("2030-03-01", () => [booking({ date: "2030-03-06", isDemo: true })]);
      const all = await store.list();
      expect(all.some((b) => b.id === real.id)).toBe(true);
      // The second call found fresh demo data and left it alone.
      expect(all.filter((b) => b.isDemo).map((b) => b.date)).toEqual(["2030-03-05"]);
    });
  });
}

// The file store must point at a temp folder before it is created, never at
// the project's own .data folder.
let dir = "";
let fileStore: BookingStore;
beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "saffron-store-"));
  vi.stubEnv("DATA_DIR", dir);
  fileStore = createFileStore();
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await rm(dir, { recursive: true, force: true });
});

storeContract("file store", () => fileStore);

describe("file store on disk", () => {
  it("keeps the file valid JSON after many writes at once", async () => {
    await Promise.all(Array.from({ length: 20 }, () => fileStore.create(booking({ date: "2030-04-01", guests: 1 }), 24)));
    const raw = await readFile(path.join(dir, "bookings.json"), "utf8");
    expect(() => JSON.parse(raw)).not.toThrow();
  });
});

// Postgres runs only when a test database is given, e.g.
//   TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5433/postgres npm test
// Use a throwaway database: the tests add rows.
const testUrl = process.env.TEST_DATABASE_URL;
const pgStore = testUrl ? createPostgresStore(testUrl) : null;
if (pgStore) storeContract("postgres store", () => pgStore);
else describe.skip("postgres store (set TEST_DATABASE_URL to run)", () => it("skipped", () => {}));
