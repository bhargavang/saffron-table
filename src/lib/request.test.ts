import { describe, expect, it } from "vitest";

import { limitAddress } from "./request";

describe("limitAddress", () => {
  it("keeps IPv4 addresses as they are", () => {
    expect(limitAddress("203.0.113.7")).toBe("203.0.113.7");
    expect(limitAddress("unknown")).toBe("unknown");
  });

  it("counts a whole IPv6 /64 block as one visitor", () => {
    const a = limitAddress("2001:db8:abcd:12:1:2:3:4");
    expect(a).toBe("2001:db8:abcd:12::/64");
    expect(limitAddress("2001:0DB8:abcd:0012:ffff::9")).toBe(a);
    expect(limitAddress("2001:db8:abcd:13::1")).not.toBe(a);
  });

  it("expands shortened IPv6 addresses before grouping", () => {
    expect(limitAddress("2001:db8::1")).toBe("2001:db8:0:0::/64");
    expect(limitAddress("::1")).toBe("0:0:0:0::/64");
  });

  it("reads IPv4 addresses written in IPv6 form", () => {
    expect(limitAddress("::ffff:198.51.100.2")).toBe("198.51.100.2");
  });
});
