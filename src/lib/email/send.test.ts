import { afterEach, describe, expect, it, vi } from "vitest";

import { sendEmail } from "./send";

const email = { to: "guest@example.com", subject: "Test", html: "<p>Hi</p>", text: "Hi" };

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("sendEmail", () => {
  it("prints to the log when no Resend key is set", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    vi.stubEnv("VERCEL", "1"); // skip writing the outbox copy
    const log = vi.spyOn(console, "info").mockImplementation(() => {});
    await sendEmail(email);
    expect(log).toHaveBeenCalledOnce();
    expect(log.mock.calls[0][0]).toContain("guest@example.com");
  });

  it("rejects when Resend returns an error, so the caller can log it", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test_key");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("rate limited", { status: 429 })));
    await expect(sendEmail(email)).rejects.toThrow(/429/);
  });

  it("gives up after a timeout instead of hanging when Resend is slow", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test_key");
    const fetchMock = vi.fn((_url: string, init: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        // Never answers on its own, like a stuck connection.
        if (init.signal?.aborted) reject(init.signal.reason);
        init.signal?.addEventListener("abort", () => reject(init.signal?.reason));
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const timeout = vi.spyOn(AbortSignal, "timeout").mockImplementation(() => AbortSignal.abort(new Error("timed out")));
    await expect(sendEmail(email)).rejects.toThrow(/timed out/);
    expect(timeout).toHaveBeenCalledWith(10_000);
  });
});
