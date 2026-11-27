import "server-only";

import { createHash } from "node:crypto";
import { headers } from "next/headers";

/**
 * A hashed form of the visitor's IP address, used as a rate-limit key.
 * The raw IP is never stored.
 *
 * On Vercel, `x-real-ip` and `x-forwarded-for` are set by Vercel's edge and
 * can't be faked by the visitor. On other hosts, put the app behind a proxy
 * that overwrites `X-Forwarded-For`; otherwise a visitor could send their own
 * header and get a fresh rate-limit key on every request.
 */
export async function clientKey(): Promise<string> {
  const h = await headers();
  const ip =
    (process.env.VERCEL ? h.get("x-real-ip")?.trim() : undefined) ||
    h.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    h.get("x-real-ip")?.trim() ||
    "unknown";
  return createHash("sha256").update(`saffron-table:${ip}`).digest("hex").slice(0, 32);
}
