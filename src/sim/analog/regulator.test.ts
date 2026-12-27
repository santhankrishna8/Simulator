import { describe, expect, it } from "vitest";
import { circuit, example, serious, titles } from "./testbench";

type Parts = Parameters<typeof circuit>[0];
const reg = (load: Parts, wires: string[], battery: Parts = { b: ["battery9v"] }) =>
  circuit({ ...battery, u: ["regulator"], ...load }, ["b.pos u.in", "u.gnd b.neg", ...wires]);

describe("5 V regulator", () => {
  it("holds 5 V, whatever the load", () => {
    const light = reg({ r: ["resistor", { ohms: 1000 }] }, ["u.out r.a", "r.b b.neg"]).run(0.05);
    expect(light.parts.u.v).toBeCloseTo(5, 2);
    expect(light.parts.b.i).toBeCloseTo(0.005 + 0.0047, 3); // the load, and its own 5 mA or so
    const heavy = reg({ m: ["motor"] }, ["u.out m.pos", "m.neg b.neg"]).run(1);
    expect(heavy.parts.u.v).toBeCloseTo(5, 1);
    expect(heavy.parts.u.p).toBeCloseTo((heavy.parts.b.v - heavy.parts.u.v) * heavy.parts.u.i, 1);
  });

  it("needs about 2 V more than it gives", () => {
    const s = reg({ r: ["resistor", { ohms: 1000 }] }, ["u.out r.a", "r.b b.neg"], { b: ["batteryAA4"] }).run(0.05);
    expect(s.parts.u.v).toBeCloseTo(6 - 1.3 - 0.006, 1);
    expect(titles(s)).toContain("input is too low");
  });

  it("limits a short circuit, says so, then cuts out as it overheats and comes back", () => {
    const t = reg({ m: ["meter", { mode: "A" }] }, ["u.out m.v", "m.com b.neg"], { b: ["battery9v"] });
    let s = t.run(0.1);
    expect(s.parts.u.i).toBeCloseTo(2.2, 1);
    expect(s.parts.u.p).toBeGreaterThan(9);
    expect(titles(s)).toContain("output is overloaded");
    expect(titles(s)).toContain("getting hot");
    let off = 0, on = 0;
    s = t.run(40, (x) => { if (/Shut down/.test(x.parts.u.extra!.State)) off++; else if (off) on++; });
    expect(off).toBeGreaterThan(100);
    expect(on).toBeGreaterThan(20);
    expect(s.parts.u.burned).toBe(false);
  });

  it("runs cooler with a heatsink", () => {
    const load = (sink: string) => {
      const t = reg({ m: ["motor"], m2: ["motor"] }, ["u.out m.pos", "m.neg b.neg", "u.out m2.pos", "m2.neg b.neg"]);
      t.prop("u", "sink", sink);
      return t.run(20);
    };
    const temp = (s: ReturnType<typeof load>) => parseFloat(s.parts.u.extra!.Heat.split("at ")[1]);
    expect(temp(load("yes"))).toBeLessThan(temp(load("no")));
  });

  it("dies backwards", () => {
    const s = circuit({ b: ["battery9v"], u: ["regulator"] }, ["b.pos u.gnd", "b.neg u.in"]).run(0.05);
    expect(s.parts.u.burned).toBe(true);
    expect(titles(s)).toContain("connected backwards");
  });

  it("charges a big capacitor without trouble, and lets it be when the input goes", () => {
    const t = circuit({ b: ["battery9v"], sw: ["switch", { pos: 1 }], u: ["regulator"], c: ["capacitor", { farads: 0.001 }], r: ["resistor", { ohms: 1000 }] }, ["b.pos sw.com", "sw.p2 u.in", "u.gnd b.neg", "u.out c.pos", "c.neg b.neg", "u.out r.a", "r.b b.neg"]);
    expect(t.run(0.2).parts.c.v).toBeCloseTo(5, 2);
    t.prop("sw", "pos", 0);
    expect(t.run(1).parts.c.v).toBeCloseTo(5 * Math.exp(-1), 1); // only the 1 kΩ drains it
  });

  it("example: 5 V on the meter", () => {
    const s = example("regulator").run(0.2);
    expect(parseFloat(s.parts.m1.reading!)).toBeCloseTo(5, 2);
    expect(s.parts.led1.i).toBeGreaterThan(0.01);
    expect(serious(s)).toEqual([]);
  });
});
