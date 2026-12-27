import { describe, expect, it } from "vitest";
import { makeLimiter, readJson } from "./limit";

const from = (ip: string) => new Request("http://x", { headers: { "x-forwarded-for": ip } });

describe("per-visitor limit", () => {
  it("stops one visitor at the limit, leaves others alone, and lets them back in later", () => {
    const limited = makeLimiter(2, 1000);
    expect([limited(from("a"), 0), limited(from("a"), 1), limited(from("a"), 2)]).toEqual([false, false, true]);
    expect(limited(from("b"), 2)).toBe(false);
    expect(limited(from("a"), 1001)).toBe(false);
  });

  it("is not escaped by making up a new address for every request", () => {
    // The platform puts the address it saw last; whatever stands before that came from the visitor.
    const limited = makeLimiter(1, 1000);
    expect(limited(from("made-up-1, 9.9.9.9"), 0)).toBe(false);
    expect(limited(from("made-up-2, 9.9.9.9"), 1)).toBe(true);
  });
});

describe("reading a request", () => {
  const post = (body: BodyInit) => new Request("http://x", { method: "POST", body, duplex: "half" } as RequestInit);
  it("gives the JSON, or null for anything else", async () => {
    expect(await readJson(post('{"a":"é"}'))).toEqual({ a: "é" });
    expect(await readJson(post("{"))).toBeNull();
    expect(await readJson(new Request("http://x"))).toBeNull();
  });
  it("stops reading a body that goes on and on", async () => {
    let sent = 0;
    const endless = new ReadableStream<Uint8Array>({ pull: (c) => void (sent += 65_536, sent > 50_000_000 ? c.close() : c.enqueue(new Uint8Array(65_536).fill(32))) });
    expect(await readJson(post(endless))).toBeNull();
    expect(sent).toBeLessThan(2_000_000);
  });
});
