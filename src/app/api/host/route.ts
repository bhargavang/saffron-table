import { ApiError, GoogleGenAI } from "@google/genai";
import type { NextRequest } from "next/server";

import { withinLimit } from "@/lib/bookings/service";
import { hostEnabled, hostLimits } from "@/lib/host/config";
import type { HostErrorCode, HostResponse } from "@/lib/host/shared";
import { parseHostRequest, runHostTurn } from "@/lib/host/turn";
import { clientKey } from "@/lib/request";
import { site } from "@/lib/site";

/** Each Gemini call gets 20 s and one retry on a server error; the whole reply has 45 s. */
export const maxDuration = 60;

let client: GoogleGenAI | null = null;
function gemini(): GoogleGenAI {
  client ??= new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    // No retry on 429: that means the free quota is used up, and waiting won't help this guest.
    httpOptions: { timeout: 20_000, retryOptions: { attempts: 2, httpStatusCodes: [500, 502, 503, 504] } },
  });
  return client;
}

const MAX_BODY_BYTES = 40_000;

/**
 * POST /api/host  { messages: [{ role, text }], draft: { date, time, … } }
 * One reply from the AI host on the booking page. See docs/api.md.
 */
export async function POST(request: NextRequest) {
  if (!hostEnabled()) return error("off", "The chat host is switched off. Please use the booking form.", 503);

  // Only this site's own pages may call it, so other websites can't use up its Gemini quota.
  const fetchSite = request.headers.get("sec-fetch-site");
  const origin = request.headers.get("origin");
  if ((fetchSite && fetchSite !== "same-origin") || (origin && !sameHost(origin, request.headers.get("host")))) {
    return error("invalid", "Not allowed.", 403);
  }
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return error("invalid", "Send JSON.", 415);
  }
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) {
    return error("invalid", "That message is too long.", 413);
  }

  let body: unknown;
  try {
    // Content-Length can be missing or wrong, so the limit is enforced while reading too.
    const text = await readCapped(request, MAX_BODY_BYTES);
    if (text === null) return error("invalid", "That message is too long.", 413);
    body = JSON.parse(text);
  } catch {
    return error("invalid", "That request didn't make sense.", 400);
  }
  const parsed = parseHostRequest(body);
  if (!parsed) return error("invalid", "That request didn't make sense.", 400);

  try {
    const key = await clientKey();
    if (!(await withinLimit(`host:${key}`, hostLimits.perVisitor, hostLimits.perVisitorWindowSeconds))) {
      return error("rate_limited", "That's a lot of messages in a short time. Please wait a few minutes, or use the booking form.", 429);
    }
    // A ceiling for the whole site, so one visitor can't use up the free Gemini quota for everyone.
    if (!(await withinLimit("host:all", hostLimits.perDay, 24 * 60 * 60))) {
      return error("busy", "The chat host has had a very busy day. Please use the booking form for now.", 503);
    }
  } catch (cause) {
    console.error("[host] rate-limit store unavailable", cause);
    return error("unavailable", unavailableMessage, 503);
  }

  try {
    const turn = await runHostTurn(gemini(), parsed, { signal: AbortSignal.timeout(45_000) });
    return Response.json({ ok: true, ...turn } satisfies HostResponse, { headers: { "Cache-Control": "no-store" } });
  } catch (cause) {
    // Log the kind of failure only: the chat itself holds guests' details.
    const status = cause instanceof ApiError ? cause.status : undefined;
    console.error("[host] Gemini call failed", cause instanceof Error ? cause.name : "unknown", status ?? "");
    if (status === 429) {
      return error("busy", "The host has answered a lot of messages today and is taking a break. Please use the booking form.", 503);
    }
    if (
      (status !== undefined && status >= 500) ||
      // Timeouts, aborts and network failures (fetch throws a TypeError).
      (status === undefined && cause instanceof Error && ["TimeoutError", "AbortError", "TypeError"].includes(cause.name))
    ) {
      return error("busy", "The host is busy right now. Please try again in a moment, or use the booking form.", 503);
    }
    return error("unavailable", unavailableMessage, 503);
  }
}

const unavailableMessage = `The chat isn't working right now. Please use the booking form, or call us on ${site.phone.display}.`;

function error(code: HostErrorCode, message: string, status: number) {
  return Response.json({ ok: false, error: code, message } satisfies HostResponse, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

/** The body as text, or null as soon as it passes `limit` bytes. */
async function readCapped(request: Request, limit: number): Promise<string | null> {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

function sameHost(origin: string, host: string | null): boolean {
  try {
    return host !== null && new URL(origin).host === host;
  } catch {
    return false;
  }
}
