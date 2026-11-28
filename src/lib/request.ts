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
  return createHash("sha256").update(`saffron-table:${limitAddress(ip)}`).digest("hex").slice(0, 32);
}

/**
 * The part of an address that identifies one visitor. An IPv6 home or phone
 * connection usually gets a whole /64 block and can pick a new address from it
 * at will, so the block counts as one visitor; IPv4 addresses count singly.
 */
export function limitAddress(ip: string): string {
  if (!ip.includes(":")) return ip;
  const mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (mapped) return mapped[1];
  const [head, tail] = ip.toLowerCase().split("::");
  const front = head ? head.split(":") : [];
  const back = tail ? tail.split(":") : [];
  const groups = tail === undefined ? front : [...front, ...Array(Math.max(0, 8 - front.length - back.length)).fill("0"), ...back];
  return `${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}
