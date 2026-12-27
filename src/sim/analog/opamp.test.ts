import { describe, expect, it } from "vitest";
import { makeState, solve, type Elem } from "../solver";
import { opampModel } from "./active";
import { circuit, example, serious, titles } from "./testbench";

/** Nodes: 1 = 5 V, 2 = signal, 3 = output, 4 = IN−, 5 = IN+. */
function run(extra: Elem[], signal: (t: number) => number, seconds: number, each?: (v: Float64Array, t: number) => void) {
  const vin: Elem = { k: "V", a: 2, b: 0, v: 0, r: 100, part: "sig" };
  const elems: Elem[] = [{ k: "V", a: 1, b: 0, v: 5, r: 0.5, part: "vcc" }, vin, { k: "X", n: [5, 4, 3, 1, 0], m: opampModel(), part: "u" }, ...extra];
  const st = makeState(elems), dt = 2e-4;
  let v!: Float64Array, worst = 0, passes = 0, steps = 0;
  for (let t = 0; t < seconds; t += dt) {
    vin.v = signal(t);
    v = solve(6, elems, st, dt);
    worst = Math.max(worst, st.passes!);
    passes += st.passes!;
    steps++;
    each?.(v, t);
  }
  return { v, worst, mean: passes / steps, dense: st.dense ?? 0 };
}
const R = (a: number, b: number, r: number): Elem => ({ k: "R", a, b, r });
const wire = (a: number, b: number): Elem => R(a, b, 0.02);

describe("op-amp model", () => {
  it("copies its input as a follower, into a load the signal could not drive", () => {
    const t = run([wire(2, 5), wire(3, 4), R(3, 0, 1000)], () => 2.345, 0.02);
    expect(t.v[3]).toBeCloseTo(2.345, 4);
    expect(t.dense).toBe(0);
    expect(t.mean).toBeLessThan(1.5);
  });

  it("multiplies by 1 + R1 / R2, and stops at the rails", () => {
    const gain = [wire(2, 5), R(3, 4, 90_000), R(4, 0, 10_000)];
    expect(run(gain, () => 0.31, 0.02).v[3]).toBeCloseTo(3.1, 3);
    expect(run(gain, () => 0.8, 0.02).v[3]).toBeGreaterThan(4.99);
    const million = [wire(2, 5), R(3, 4, 1e6), R(4, 0, 1e4)]; // gain 101
    const t = run(million, () => 0.02, 0.05);
    expect(t.v[3]).toBeCloseTo(2.02, 3);
    expect(t.dense).toBe(0);
  });

  it("inverts about a reference", () => {
    const t = run([R(1, 5, 10_000), R(5, 0, 10_000), R(2, 4, 10_000), R(4, 3, 20_000)], () => 2, 0.02);
    expect(t.v[3]).toBeCloseTo(2.5 + 2 * 0.5 * (10_000 / 10_100), 2); // the source's 100 ohms count too
  });

  it("rolls off as a 1 MHz gain-bandwidth amplifier does", () => {
    // Gain 1001, so it settles with a time constant of 1001 / (2 pi 1 MHz) = 159 us.
    const seen: number[] = [];
    const t0 = 0.01;
    run([wire(2, 5), R(3, 4, 1e6), R(4, 0, 1e3)], (t) => (t < t0 ? 0 : 0.003), 0.02, (v, t) => t >= t0 && seen.push(v[3]));
    expect(seen[0]).toBeGreaterThan(1.2); // implicit steps: 3.003 x (1 - 1 / (1 + 0.2 / 0.159)) = 1.67
    expect(seen[0]).toBeLessThan(2.2);
    expect(seen.at(-1)).toBeCloseTo(3.003, 2);
  });

  it("is a comparator without feedback, switching within a step and staying quick to solve", () => {
    const half = [R(1, 4, 10_000), R(4, 0, 10_000), wire(2, 5), R(3, 0, 1000)];
    let wrong = 0;
    const t = run(half, (s) => 2.5 + 2 * Math.sin(2 * Math.PI * 50 * s), 0.1, (v, s) => {
      const above = Math.sin(2 * Math.PI * 50 * s);
      if (Math.abs(above) > 0.1 && v[3] > 2.5 !== above > 0) wrong++;
    });
    expect(wrong).toBe(0);
    expect(t.worst).toBeLessThan(10);
    expect(t.mean).toBeLessThan(1.4);
    expect(t.dense).toBe(0);
  });

  it("has two thresholds with positive feedback (Schmitt trigger)", () => {
    // IN+ sits between the output (via 100 k) and 2.5 V (47 k to each rail, so 23.5 k).
    const schmitt = [R(1, 5, 47_000), R(5, 0, 47_000), R(3, 5, 100_000), wire(2, 4), R(3, 0, 10_000)];
    const flips: [number, number][] = [];
    let last: boolean | undefined;
    const slope = (s: number) => (s < 0.5 ? s * 10 : 10 - s * 10);
    const t = run(schmitt, slope, 1, (v, s) => {
      const high = v[3] > 2.5;
      if (last !== undefined && high !== last && s > 0.01) flips.push([slope(s), v[3]]);
      last = high;
    });
    const w = 2.5 * (23.5 / 123.5); // 0.476 V either side of the middle
    expect(flips).toHaveLength(2);
    expect(flips[0][0]).toBeCloseTo(2.5 + w, 1);
    expect(flips[0][1]).toBeLessThan(0.1);
    expect(flips[1][0]).toBeCloseTo(2.5 - w, 1);
    expect(flips[1][1]).toBeGreaterThan(4.9);
    expect(t.worst).toBeLessThan(15);
    expect(t.dense).toBe(0);
  });

  it("oscillates with a capacitor (relaxation oscillator) at 1 / (2 R C ln 3)", () => {
    // Equal feedback resistors about 2.5 V: thresholds at a quarter and three quarters.
    const edges: number[] = [];
    let last = false;
    const rc = 0.01; // 10 k and 1 uF
    const t = run([R(1, 5, 20_000), R(5, 0, 20_000), R(3, 5, 10_000), R(3, 4, 10_000), { k: "C", a: 4, b: 0, c: 1e-6, part: "c" }], () => 0, 1, (v, s) => {
      const high = v[3] > 2.5;
      if (high && !last) edges.push(s);
      last = high;
    });
    const period = (edges.at(-1)! - edges[1]) / (edges.length - 2);
    expect(period / (2 * rc * Math.log(3))).toBeGreaterThan(0.97);
    expect(period / (2 * rc * Math.log(3))).toBeLessThan(1.06);
    expect(t.worst).toBeLessThan(15);
  });

  it("limits its output current near 20 mA", () => {
    const t = run([wire(2, 5), wire(3, 4), R(3, 0, 10)], () => 3, 0.02);
    expect(t.v[3] / 10).toBeCloseTo(0.0207, 2); // 6 mA + 4.6 mA/V x 3.2 V
    expect(t.worst).toBeLessThan(20);
  });

  it("solves a chain: buffer, inverting amplifier and an LED on the end", () => {
    const elems: Elem[] = [
      { k: "V", a: 1, b: 0, v: 5, r: 0.5, part: "vcc" }, { k: "V", a: 2, b: 0, v: 1, r: 10_000, part: "sig" },
      { k: "X", n: [2, 3, 3, 1, 0], m: opampModel(), part: "u" },
      R(3, 4, 10_000), R(4, 5, 10_000), R(1, 6, 10_000), R(6, 0, 10_000),
      { k: "X", n: [6, 4, 5, 1, 0], m: opampModel(), part: "u" },
      { k: "D", a: 5, b: 7, is: 1e-18, nvt: 0.0517, part: "led" }, R(7, 0, 220),
    ];
    const st = makeState(elems);
    let v!: Float64Array;
    for (let k = 0; k < 50; k++) v = solve(8, elems, st, 2e-4);
    expect(v[3]).toBeCloseTo(1, 3);
    expect(v[5]).toBeCloseTo(4, 2); // 2.5 + (2.5 - 1)
    expect(st.passes).toBeLessThan(6);
    expect(st.dense ?? 0).toBe(0);
  });
});

describe("op-amp on the bench", () => {
  const supply = ["b.pos u.vdd", "u.vss b.neg"];
  it("is destroyed by a 9 V battery, and by a reversed supply", () => {
    expect(titles(circuit({ b: ["battery9v"], u: ["opamp"] }, supply).run(0.05))).toContain("destroyed by too much voltage");
    expect(titles(circuit({ b: ["batteryAA2"], u: ["opamp"] }, ["b.pos u.vss", "u.vdd b.neg"]).run(0.05))).toContain("Op-amp connected backwards");
  });
  it("warns about a floating input, but not about an amplifier left alone", () => {
    const t = circuit({ b: ["batteryAA2"], u: ["opamp"], r: ["resistor", { ohms: 1000 }] }, [...supply, "u.outa r.a", "r.b b.neg", "u.inap b.neg"]);
    expect(titles(t.run(0.05))).toContain("INA− is floating");
    const idle = circuit({ b: ["batteryAA2"], u: ["opamp"] }, supply).run(0.05);
    expect(serious(idle)).toEqual([]);
  });
  it("warns when an input is above the supply, or an output is overloaded", () => {
    const high = circuit({ b: ["batteryAA2"], c: ["battery9v"], u: ["opamp"] }, [...supply, "c.neg b.neg", "c.pos u.inap", "u.inan u.outa"]).run(0.05);
    expect(titles(high)).toMatch(/INA\+.* outside the supply/);
    const load = circuit({ b: ["batteryAA4"], u: ["opamp"], r: ["resistor", { ohms: 10 }] }, [...supply, "u.inap u.vdd", "u.inan u.outa", "u.outa r.a", "r.b b.neg"]).run(0.05);
    expect(titles(load)).toContain("output A is overloaded");
  });
  it("says so without power", () => {
    expect(titles(circuit({ b: ["batteryAA2"], u: ["opamp"] }, ["u.vss b.neg"]).run(0.05))).toContain("Op-amp has no power");
  });

  it("example: the LED comes on in the dark, at the level the knob sets", () => {
    const t = example("opamp");
    const lit = (light: number, knob: number) => {
      t.prop("ldr1", "t", light);
      t.prop("pot1", "t", knob);
      const s = t.run(0.1);
      expect(serious(s)).toEqual([]);
      return s.parts.led1.i > 0.005;
    };
    expect(lit(0.3, 0.5)).toBe(true); // 126 k in the sensor against 10 k
    expect(lit(0.9, 0.5)).toBe(false); // 2 k
    expect(lit(0.3, 0.98)).toBe(false); // threshold near 0 V
  });
});
