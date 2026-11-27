import { createHmac } from "node:crypto";

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  createSessionToken,
  demoPasswordInUse,
  isValidSessionToken,
  SESSION_SECONDS,
  sessionSecret,
} from "./admin-session";

// The site ships with the demo banner on (site.demo.show = true).

afterEach(() => {
  vi.unstubAllEnvs();
});

function setEnv(env: Record<string, string>) {
  for (const key of ["ADMIN_PASSWORD", "ADMIN_PASSWORD_HASH", "ADMIN_SESSION_SECRET", "SAFFRON_BUILD_SESSION_KEY"]) {
    vi.stubEnv(key, "");
  }
  vi.stubEnv("NODE_ENV", "production");
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
}

/** A token forged the old way: signed with the (public) password. */
function forge(key: string, expires = Math.floor(Date.now() / 1000) + 10 * 365 * 86_400) {
  const sig = createHmac("sha256", key).update(`saffron-admin:${expires}`).digest("base64url");
  return `${expires}.${sig}`;
}

describe("demo password", () => {
  it("applies only while no real password is set", () => {
    setEnv({});
    expect(demoPasswordInUse()).toBe("saffron-demo");
    setEnv({ ADMIN_PASSWORD: "a-real-password" });
    expect(demoPasswordInUse()).toBeNull();
    setEnv({ ADMIN_PASSWORD_HASH: "scrypt:abc:def" });
    expect(demoPasswordInUse()).toBeNull();
  });
});

describe("session signing key", () => {
  it("is never the password, even in the demo", () => {
    setEnv({ SAFFRON_BUILD_SESSION_KEY: "build-key" });
    expect(sessionSecret()).toBe("build-key");
    expect(isValidSessionToken(forge("saffron-demo"))).toBe(false);
  });

  it("uses ADMIN_SESSION_SECRET when it is set", () => {
    setEnv({ ADMIN_PASSWORD: "a-real-password", ADMIN_SESSION_SECRET: "long-random-secret" });
    expect(sessionSecret()).toBe("long-random-secret");
    expect(isValidSessionToken(createSessionToken())).toBe(true);
    expect(isValidSessionToken(forge("a-real-password"))).toBe(false);
  });

  it("is missing in production with a real password and no secret, so sign-in is refused", () => {
    setEnv({ ADMIN_PASSWORD: "a-real-password", SAFFRON_BUILD_SESSION_KEY: "build-key" });
    expect(sessionSecret()).toBeNull();
    expect(() => createSessionToken()).toThrow(/ADMIN_SESSION_SECRET/);
    expect(isValidSessionToken(forge("a-real-password"))).toBe(false);
  });

  it("falls back to the build key in local development", () => {
    setEnv({ ADMIN_PASSWORD: "dev-password", SAFFRON_BUILD_SESSION_KEY: "build-key" });
    vi.stubEnv("NODE_ENV", "development");
    expect(sessionSecret()).toBe("build-key");
  });
});

describe("session tokens", () => {
  it("expire after the session length", () => {
    setEnv({ SAFFRON_BUILD_SESSION_KEY: "build-key" });
    const issued = Date.now();
    const token = createSessionToken(issued);
    expect(isValidSessionToken(token, issued + 1000)).toBe(true);
    expect(isValidSessionToken(token, issued + (SESSION_SECONDS + 60) * 1000)).toBe(false);
  });

  it("reject tampered or missing tokens", () => {
    setEnv({ SAFFRON_BUILD_SESSION_KEY: "build-key" });
    const [expires, sig] = createSessionToken().split(".");
    expect(isValidSessionToken(`${Number(expires) + 86_400}.${sig}`)).toBe(false);
    expect(isValidSessionToken(undefined)).toBe(false);
    expect(isValidSessionToken("garbage")).toBe(false);
  });
});
