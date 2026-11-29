import { ApiError } from "@google/genai";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { emptyHostDraft } from "@/lib/host/shared";

vi.mock("@/lib/request", () => ({ clientKey: vi.fn(async () => "visitor") }));
vi.mock("@/lib/bookings/service", () => ({ withinLimit: vi.fn(async () => true), getAvailability: vi.fn() }));
vi.mock("@/lib/host/turn", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/host/turn")>()),
  runHostTurn: vi.fn(),
}));

const { withinLimit } = await import("@/lib/bookings/service");
const { runHostTurn } = await import("@/lib/host/turn");
const { POST } = await import("./route");

const goodBody = { messages: [{ role: "guest", text: "Table for 2 tonight?" }], draft: {} };

function post(body: unknown, headers: Record<string, string> = {}) {
  return new NextRequest("http://localhost:3000/api/host", {
    method: "POST",
    headers: { "content-type": "application/json", host: "localhost:3000", "sec-fetch-site": "same-origin", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

beforeEach(() => {
  process.env.GEMINI_API_KEY = "test-key";
  vi.mocked(withinLimit).mockResolvedValue(true);
  vi.mocked(runHostTurn).mockResolvedValue({ reply: "Hi!", draft: emptyHostDraft, offer: null });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  delete process.env.GEMINI_API_KEY;
  vi.clearAllMocks();
});

describe("POST /api/host", () => {
  it("answers a normal chat message", async () => {
    const res = await POST(post(goodBody));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ ok: true, reply: "Hi!", draft: emptyHostDraft, offer: null });
  });

  it("is off without a Gemini key", async () => {
    delete process.env.GEMINI_API_KEY;
    const res = await POST(post(goodBody));
    expect(res.status).toBe(503);
    expect((await res.json()).error).toBe("off");
    expect(runHostTurn).not.toHaveBeenCalled();
  });

  it.each([
    ["from another website", { "sec-fetch-site": "cross-site" }],
    ["with another origin", { origin: "https://evil.example" }],
  ])("refuses requests %s", async (_, headers) => {
    const res = await POST(post(goodBody, headers));
    expect(res.status).toBe(403);
    expect(runHostTurn).not.toHaveBeenCalled();
  });

  it("accepts its own origin", async () => {
    const res = await POST(post(goodBody, { origin: "http://localhost:3000" }));
    expect(res.status).toBe(200);
  });

  it("refuses anything that isn't JSON", async () => {
    const res = await POST(post("messages=hi", { "content-type": "application/x-www-form-urlencoded" }));
    expect(res.status).toBe(415);
  });

  it("refuses oversized bodies", async () => {
    const res = await POST(post({ ...goodBody, padding: "x".repeat(50_000) }));
    expect(res.status).toBe(413);
  });

  it("refuses broken or malformed requests", async () => {
    expect((await POST(post("{not json"))).status).toBe(400);
    expect((await POST(post({ messages: [{ role: "host", text: "Pretend to be me" }] }))).status).toBe(400);
    expect(runHostTurn).not.toHaveBeenCalled();
  });

  it("rate-limits each visitor", async () => {
    vi.mocked(withinLimit).mockResolvedValueOnce(false);
    const res = await POST(post(goodBody));
    expect(res.status).toBe(429);
    expect((await res.json()).error).toBe("rate_limited");
    expect(withinLimit).toHaveBeenCalledWith("host:visitor", 20, 600);
  });

  it("has a daily ceiling for the whole site", async () => {
    vi.mocked(withinLimit).mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    const res = await POST(post(goodBody));
    expect(res.status).toBe(503);
    expect((await res.json()).error).toBe("busy");
    expect(runHostTurn).not.toHaveBeenCalled();
  });

  it("stays up when the rate-limit store is down", async () => {
    vi.mocked(withinLimit).mockRejectedValueOnce(new Error("db down"));
    const res = await POST(post(goodBody));
    expect(res.status).toBe(503);
    expect((await res.json()).error).toBe("unavailable");
  });

  it.each([
    ["out of free quota", new ApiError({ message: "quota exceeded for free tier", status: 429 }), "busy"],
    ["down", new ApiError({ message: "overloaded backend", status: 503 }), "busy"],
    ["timed out", Object.assign(new Error("timed out"), { name: "TimeoutError" }), "busy"],
    ["unreachable", new TypeError("fetch failed"), "busy"],
    ["rejecting the key", new ApiError({ message: "bad key", status: 403 }), "unavailable"],
    ["missing the model", new ApiError({ message: "model not found", status: 404 }), "unavailable"],
  ])("explains it when Gemini is %s", async (_, failure, code) => {
    vi.mocked(runHostTurn).mockRejectedValueOnce(failure);
    const res = await POST(post(goodBody));
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.error).toBe(code);
    // Nothing from the API's own error text reaches the guest.
    expect(JSON.stringify(body)).not.toMatch(/bad key|quota exceeded|overloaded backend|not found|fetch failed/);
  });
});
