import { describe, expect, it } from "vitest";
import type { Snapshot } from "../engine";
import { circuit, example, serious, titles } from "./testbench";

const VCC = ["b.pos u.vcc", "u.gnd b.neg", "u.reset u.vcc"];
const ASTABLE = [...VCC, "u.vcc r1.a", "r1.b u.dis", "u.dis r2.a", "r2.b u.thr", "u.thr u.trig", "u.thr c.pos", "c.neg b.neg"];
const astable = (r1: number, r2: number, c: number, more: Parameters<typeof circuit>[0] = {}, wires: string[] = []) =>
  circuit({ b: ["battery9v"], u: ["ne555"], r1: ["resistor", { ohms: r1 }], r2: ["resistor", { ohms: r2 }], c: ["capacitor", { farads: c }], ...more }, [...ASTABLE, ...wires]);
const hz = (s: Snapshot, id = "u") => {
  const [n, unit] = s.parts[id].extra!.Frequency.split(" ");
  return parseFloat(n) * (unit === "kHz" ? 1000 : unit === "mHz" ? 0.001 : 1);
};

describe("555 as a blinker", () => {
  it.each([
    [10_000, 68_000, 1e-5, 4], // 1 Hz
    [10_000, 10_000, 1e-6, 0.3], // 48 Hz
    [1_000, 10_000, 1e-7, 0.05], // 686 Hz
    [1_000, 3_300, 1e-7, 0.05], // 1.9 kHz
    [1_000, 1_000, 1e-7, 0.05], // 4.8 kHz
    [1_000, 1_000, 4.7e-8, 0.05], // 10 kHz
  ])("R1 %d, R2 %d, C %d matches 1.44 / ((R1 + 2 R2) C)", (r1, r2, c, seconds) => {
    const s = astable(r1, r2, c).run(seconds);
    const ideal = 1.44 / ((r1 + 2 * r2) * c);
    expect(hz(s) / ideal).toBeGreaterThan(0.96);
    expect(hz(s) / ideal).toBeLessThan(1.03);
    expect(titles(s)).toBe("");
  });

  it("is high for (R1 + R2) / (R1 + 2 R2) of the time, seen from outside too", () => {
    const t = astable(10_000, 10_000, 1e-6);
    t.run(0.1);
    let high = 0, n = 0;
    for (let k = 0; k < 5000; k++) {
      n++;
      if (t.engine.advance(t.doc, new Set(), 0.0002).volts["u.out"] > 4) high++;
    }
    expect(high / n).toBeCloseTo(2 / 3, 1);
    expect(parseFloat(t.run(0.1).parts.u.extra!["Time high"])).toBeCloseTo(67, -0.5);
  });

  it("swings the capacitor between a third and two thirds of the supply", () => {
    const t = astable(10_000, 47_000, 1e-6);
    t.run(0.2);
    let lo = 9, hi = 0;
    for (let k = 0; k < 1000; k++) {
      const v = t.engine.advance(t.doc, new Set(), 0.0002).volts["u.thr"];
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    expect(lo).toBeCloseTo(3, 0.7);
    expect(hi).toBeCloseTo(6, 0.7);
    expect(hi).toBeLessThan(6.02);
  });

  it("slows down when CTRL is raised, and stops when RESET is low", () => {
    const normal = hz(astable(10_000, 10_000, 1e-6).run(0.4));
    const up = hz(astable(10_000, 10_000, 1e-6, { rc: ["resistor", { ohms: 5000 }] }, ["rc.a u.vcc", "rc.b u.ctrl"]).run(0.4));
    expect(up).toBeLessThan(normal * 0.9);
    const t = astable(10_000, 10_000, 1e-6);
    t.doc.wires = t.doc.wires.filter((w) => w.id !== "w2");
    t.doc.wires.push({ id: "z", a: { part: "u", pin: "reset" }, b: { part: "b", pin: "neg" }, color: "" });
    const s = t.run(0.3);
    expect(s.volts["u.out"]).toBeLessThan(0.1);
    expect(s.parts.u.extra!.Frequency).toBe("–");
  });

  it("admits when it is too fast to follow", () => {
    expect(titles(astable(1000, 1000, 1e-9).run(0.05))).toContain("Too fast to simulate");
  });
});

describe("555 as a one-shot", () => {
  it("gives one pulse of 1.1 R C for each press", () => {
    const t = circuit(
      { b: ["battery9v"], u: ["ne555"], r: ["resistor", { ohms: 100_000 }], c: ["capacitor", { farads: 1e-6 }], rp: ["resistor", { ohms: 10_000 }], sw: ["button"] },
      [...VCC, "u.vcc r.a", "r.b u.thr", "u.thr u.dis", "u.thr c.pos", "c.neg b.neg", "u.vcc rp.a", "rp.b u.trig", "u.trig sw.a1", "sw.b1 b.neg"],
    );
    t.run(0.5); // power-up may start one pulse
    const time = () => {
      let high = 0;
      for (let k = 0; k < 2000; k++) if (t.engine.advance(t.doc, new Set(k < 50 ? ["sw"] : []), 0.0002).volts["u.out"] > 4) high++;
      return high * 0.0002;
    };
    expect(time()).toBeCloseTo(0.11, 2.3);
    expect(time()).toBeCloseTo(0.11, 2.3);
    expect(t.run(0.5).volts["u.out"]).toBeLessThan(0.1);
  });
});

describe("555 on the bench", () => {
  it("cannot reach its supply, and gives less under load", () => {
    const always = (ohms: number) => circuit({ b: ["battery9v"], u: ["ne555"], r: ["resistor", { ohms }] }, [...VCC, "u.trig b.neg", "u.thr b.neg", "u.out r.a", "r.b b.neg"]).run(0.02);
    const light = always(1000);
    expect(light.volts["u.vcc"] - light.volts["u.out"]).toBeGreaterThan(1.1);
    expect(light.volts["u.vcc"] - light.volts["u.out"]).toBeLessThan(1.6);
    expect(titles(always(10))).toContain("overloaded");
  });
  it("warns about floating inputs, a missing RESET wire, low supply and wrong polarity", () => {
    const open = circuit({ b: ["battery9v"], u: ["ne555"] }, ["b.pos u.vcc", "u.gnd b.neg"]).run(0.02);
    expect(titles(open)).toContain("TRIG and THR are floating");
    expect(titles(open)).toContain("RESET is not connected");
    expect(titles(circuit({ b: ["batteryAA2"], u: ["ne555"] }, VCC).run(0.02))).toContain("supply is too low");
    expect(titles(circuit({ b: ["battery9v"], u: ["ne555"] }, ["b.pos u.gnd", "u.vcc b.neg"]).run(0.05))).toContain("555 connected backwards");
  });
  it("example: blinks about once a second", () => {
    const t = example("ne555");
    let flips = 0, last = false;
    const s = t.run(5, (x) => {
      const lit = x.parts.led1.i > 0.005;
      if (lit !== last) flips++;
      last = lit;
    });
    expect(hz(s, "u1")).toBeCloseTo(1.44 / (146_000 * 1e-5), 1);
    expect(flips).toBeGreaterThan(7);
    expect(flips).toBeLessThan(12);
    expect(serious(s)).toEqual([]);
  });
});
