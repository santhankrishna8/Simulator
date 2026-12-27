import { describe, expect, it } from "vitest";
import { makeLimiter } from "./limit";

const from = (ip: string) => new Request("http://x", { headers: { "x-forwarded-for": ip } });

describe("per-visitor limit", () => {
  it("stops one visitor at the limit, leaves others alone, and lets them back in later", () => {
    const limited = makeLimiter(2, 1000);
    expect([limited(from("a"), 0), limited(from("a"), 1), limited(from("a"), 2)]).toEqual([false, false, true]);
    expect(limited(from("b"), 2)).toBe(false);
    expect(limited(from("a"), 1001)).toBe(false);
  });
});
