import { describe, expect, it } from "vitest";
import { Ds3231 } from "./ds3231";

function clock() {
  const c = new Ds3231(true);
  const write = (...bytes: number[]) => {
    c.start();
    c.connect(true);
    bytes.forEach((b) => c.write(b));
    c.stop();
  };
  /** Read `n` registers from `at`, with `each` run between bytes, as time passes on a real bus. */
  const read = (at: number, n: number, each = () => {}) => {
    c.start();
    c.connect(true);
    c.write(at);
    c.start(); // repeated start, as after endTransmission(false)
    c.connect(false);
    const out = Array.from({ length: n }, () => { const b = c.read(); each(); return b; });
    c.stop();
    return out;
  };
  return { c, write, read };
}

describe("DS3231 registers", () => {
  it("gives the hour back in 12-hour form once set that way", () => {
    const { c, write, read } = clock();
    write(2, 0x40 | 0x20 | 0x11); // 11 PM
    expect(read(2, 1)).toEqual([0x71]);
    c.advance(3600);
    expect(read(2, 1)).toEqual([0x52]); // 12 AM
    c.advance(12 * 3600);
    expect(read(2, 1)).toEqual([0x72]); // 12 PM
    write(2, 0x15);
    expect(read(2, 1)).toEqual([0x15]);
  });

  it("never mixes two moments in one reading", () => {
    const { c, write, read } = clock();
    write(0, 0x59, 0x59, 0x23, 1, 0x31, 0x12, 0x25);
    // The second rolls over while the bytes are on their way: 2025-12-31 23:59:59 must stay whole.
    expect(read(0, 7, () => c.advance(0.5))).toEqual([0x59, 0x59, 0x23, 1, 0x31, 0x12, 0x25]);
    expect(read(0, 7)).toEqual([0x02, 0, 0, 2, 1, 1, 0x26]);
  });

  it("keeps the day of the week it is given, and counts it on", () => {
    const { c, write, read } = clock();
    write(3, 5);
    expect(read(3, 1)).toEqual([5]);
    c.advance(3 * 86400);
    expect(read(3, 1)).toEqual([1]);
  });

  it("finishes a temperature conversion instead of staying busy for ever", () => {
    const { write, read } = clock();
    write(0x0e, 0x3c);
    expect(read(0x0e, 1)[0] & 0x20).toBe(0);
  });
});
