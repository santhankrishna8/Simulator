import { describe, expect, it } from "vitest";
import { circuit, example, serious, titles } from "./testbench";

describe("inductor", () => {
  const series = (henries: string, ohms: number) =>
    circuit({ b: ["battery9v"], r: ["resistor", { ohms }], l: ["inductor", { henries }] }, ["b.pos r.a", "r.b l.a", "l.b b.neg"]);

  it("lets current build up with time constant L / R", () => {
    // 100 mH with 1.7 + 100 + 90 ohms: 9 / 191.7 = 46.9 mA in the end, and L / R = 0.52 ms.
    const t = series("0.1", 100);
    const at = (ms: number) => { const s = t.engine.advance(t.doc, new Set(), ms / 1000); return s.volts["r.a"] - s.volts["r.b"]; };
    const first = at(0.2) / 100;
    expect(first).toBeGreaterThan(0.01);
    expect(first).toBeLessThan(0.0165); // exactly: 46.9 x (1 - e^-0.383) = 14.9 mA
    expect(at(5) / 100).toBeCloseTo(0.0469, 3);
  });

  it("is only its wire's resistance to a steady current", () => {
    const s = series("0.01", 100).run(0.1);
    expect(s.parts.l.v / s.parts.l.i).toBeCloseTo(13, 1);
    expect(s.parts.l.i).toBeCloseTo(9 / 114.7, 3);
  });

  it("warns above its rating, and burns without a resistor", () => {
    const t = circuit({ b: ["battery9v"], l: ["inductor", { henries: "0.01" }] }, ["b.pos l.a", "l.b b.neg"]);
    expect(titles(t.run(0.02))).toContain("over its current rating");
    const s = t.run(2);
    expect(s.parts.l.burned).toBe(true);
    expect(s.parts.b.i).toBeLessThan(1e-6);
  });

  it("destroys a transistor that switches it off with no diode", () => {
    const parts = { b: ["battery9v"], l: ["inductor", { henries: "0.1" }], q: ["npn"], rb: ["resistor", { ohms: 1000 }], sw: ["button"] };
    const wires = ["b.pos l.a", "l.b q.c", "q.e b.neg", "b.pos sw.a1", "sw.b1 rb.a", "rb.b q.b"];
    const bare = circuit(parts as never, wires);
    bare.press("sw");
    bare.run(0.05);
    bare.press();
    expect(titles(bare.run(0.05))).toContain("destroyed by a voltage spike");
    const safe = circuit({ ...parts, d: ["diode"] } as never, [...wires, "d.anode q.c", "d.cathode b.pos"]);
    safe.press("sw");
    safe.run(0.05);
    safe.press();
    expect(safe.run(0.05).parts.q.burned).toBe(false);
  });

  it("example: the LED only flashes when the button is let go", () => {
    const t = example("inductor");
    expect(t.run(0.1).parts.led1.i).toBeLessThan(1e-5);
    t.press("btn");
    let s = t.run(0.1);
    expect(s.parts.led1.i).toBeLessThan(1e-5); // backwards to the battery
    expect(s.parts.l1.i).toBeCloseTo(9 / 191.8, 3);
    expect(serious(s)).toEqual([]);
    t.press();
    let charge = 0;
    s = t.run(0.05, (x) => (charge += x.parts.led1.i * 0.01));
    // Roughly L x I = V x t: the coil pushes 0.1 x 0.047 volt-seconds out through the LED and its own wire.
    expect(charge).toBeGreaterThan(10e-6);
    expect(charge).toBeLessThan(60e-6);
    expect(s.parts.led1.i).toBeLessThan(1e-5);
  });
});
