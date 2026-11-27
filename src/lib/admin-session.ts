import { createHmac, timingSafeEqual } from "node:crypto";

import { site } from "./site";

/**
 * Signed session token for the admin: "<expiry>.<signature>". Nothing is kept
 * in server memory, so any number of server instances can check it.
 * Used by both proxy.ts and the admin pages.
 */

export const ADMIN_COOKIE = "st_admin";
export const SESSION_SECONDS = 12 * 60 * 60;

/**
 * The public demo password from site.ts, when it applies: only while the
 * demo banner is on and no real password has been configured. Setting
 * ADMIN_PASSWORD or ADMIN_PASSWORD_HASH, or turning the demo off, disables it.
 */
export function demoPasswordInUse(): string | null {
  if (!site.demo.show) return null;
  if (process.env.ADMIN_PASSWORD || process.env.ADMIN_PASSWORD_HASH) return null;
  return site.demo.adminPassword;
}

/**
 * The key that signs admin sessions. It is never the password: in the demo the
 * password is public, and anyone who knows the key can mint a session cookie.
 *
 * - ADMIN_SESSION_SECRET when it's set (required in production once a real
 *   password is configured).
 * - Otherwise, for the public demo and for local development, a random key
 *   generated when the app is built (see `env` in next.config.ts). Every server
 *   instance of a deployment shares it, and each new deployment signs everyone out.
 */
export function sessionSecret(): string | null {
  const configured = process.env.ADMIN_SESSION_SECRET;
  if (configured) return configured;

  const realPassword = process.env.ADMIN_PASSWORD || process.env.ADMIN_PASSWORD_HASH;
  if (realPassword && process.env.NODE_ENV === "production") return null;

  return process.env.SAFFRON_BUILD_SESSION_KEY || null;
}

const secret = sessionSecret;

function sign(expires: number, key: string): string {
  return createHmac("sha256", key).update(`saffron-admin:${expires}`).digest("base64url");
}

export function createSessionToken(now: number = Date.now()): string {
  const key = secret();
  if (!key) throw new Error("No admin session key: set ADMIN_SESSION_SECRET");
  const expires = Math.floor(now / 1000) + SESSION_SECONDS;
  return `${expires}.${sign(expires, key)}`;
}

export function isValidSessionToken(token: string | undefined, now: number = Date.now()): boolean {
  const key = secret();
  if (!key || !token) return false;
  const [expPart, sig] = token.split(".");
  const expires = Number(expPart);
  if (!Number.isInteger(expires) || !sig || expires * 1000 < now) return false;
  const expected = Buffer.from(sign(expires, key));
  const given = Buffer.from(sig);
  return expected.length === given.length && timingSafeEqual(expected, given);
}
