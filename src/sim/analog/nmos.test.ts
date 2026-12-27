import { describe, expect, it } from "vitest";
import { makeState, solve, type Elem } from "../solver";
import { nmosModel } from "./active";
import { circuit, example, serious, titles } from "./testbench";

describe("MOSFET model", () => {
  // Gate drive, a load to 5 V, and the channel: threshold 1.8 V, k = 25.
  const stage = (vg: number, load: number): Elem[] => [
    { k: "V", a: 1, b: 0, v: 5, r: 1e-6, part: "bat" },
    { k: "V", a: 2, b: 0, v: vg, r: 220, part: "drv" },
    { k: "R", a: 1, b: 3, r: load },
    { k: "X", n: [3, 2, 0], m: nmosModel(1.8, 25), part: "q" },
  ];
  const run = (elems: Elem[], nodes = 4) => {
    const st = makeState(elems);
    let v = solve(nodes, elems, st, 2e-4);
    v = solve(nodes, elems, st, 2e-4);
    return { v, st };
  };

  it("follows the square law when saturated", () => {
    const { v } = run(stage(2.0, 1)); // I = 25 / 2 x 0.2^2 = 0.5 A
    expect(5 - v[3]).toBeGreaterThan(0.49);
    expect(5 - v[3]).toBeLessThan(0.52);
  });
  it("is a small resistance when fully on", () => {
    const { v } = run(stage(5, 5)); // 1 / (25 x 3.2) = 12.5 milliohms, with 1 A in it
    expect(v[3]).toBeCloseTo(0.0125, 3);
  });
  it("is off below its threshold", () => {
    expect(run(stage(1, 1000)).v[3]).toBeGreaterThan(4.999);
  });
  it("stays on the fast sparse route, even with a floating gate or heavy feedback", () => {
    const float = stage(5, 5);
    (float[1] as { r: number }).r = 1e9;
    (float[1] as { v: number }).v = 1e4;
    const feedback: Elem[] = [stage(0, 1)[0], { k: "R", a: 1, b: 3, r: 10 }, { k: "R", a: 3, b: 2, r: 1e6 }, stage(0, 1)[3]];
    for (const c of [stage(5, 5), stage(2, 1), float, feedback]) {
      const { v, st } = run(c);
      expect(st.dense ?? 0).toBe(0);
      expect(st.passes).toBeLessThan(12);
      expect(v.every(Number.isFinite)).toBe(true);
    }
    // Drain joined to gate: V settles where 25 / 2 x (V - 1.8)^2 = (5 - V) / 10, which is 1.955 V.
    expect(run(feedback).v[3]).toBeCloseTo(1.955, 1);
  });
});

describe("MOSFET on the bench", () => {
  const parts = { b: ["batteryAA4"], m: ["motor"], q: ["nmos"], sw: ["button"], rp: ["resistor", { ohms: 10000 }] };
  const wires = ["b.pos m.pos", "m.neg q.d", "q.s b.neg", "b.pos sw.a1", "sw.b1 q.g", "q.g rp.a", "rp.b b.neg"];

  it("switches a motor from a gate that takes no current", () => {
    const t = circuit(parts as never, wires);
    let s = t.run(0.5);
    expect(Math.abs(s.parts.m.rpm!)).toBeLessThan(1);
    t.press("sw");
    s = t.run(1);
    expect(s.parts.m.rpm).toBeGreaterThan(5000);
    expect(s.parts.q.v).toBeLessThan(0.05);
    expect(s.parts.q.extra?.State).toBe("Fully on");
    expect(serious(s)).toEqual([]);
    t.press();
    expect(Math.abs(t.run(0.02).parts.q.i)).toBeLessThan(1e-5);
  });

  it("warns that a floating gate keeps its charge", () => {
    const t = circuit(parts as never, wires.filter((w) => !w.includes("rp.")));
    expect(titles(t.run(0.1))).toContain("gate is floating");
    t.press("sw");
    expect(titles(t.run(0.5))).not.toContain("floating");
    t.press();
    const s = t.run(0.3);
    expect(s.parts.m.rpm).toBeGreaterThan(3000); // still running, with the button up
    expect(titles(s)).toContain("gate is floating");
  });

  it("conducts through its body diode when wired back to front", () => {
    const t = circuit(parts as never, wires.map((w) => w.replace("q.d", "q.x").replace("q.s", "q.d").replace("q.x", "q.s")));
    const s = t.run(1);
    expect(s.parts.m.rpm).toBeGreaterThan(3000);
    expect(titles(s)).toContain("backwards through the MOSFET");
  });

  it("overheats when only half open", () => {
    // Just past its threshold: a few hundred milliamps with most of the battery's voltage across the MOSFET.
    const t = circuit({ b: ["battery9v"], q: ["nmos"], r1: ["resistor", { ohms: 33000 }], r2: ["resistor", { ohms: 10000 }] }, ["b.pos q.d", "q.s b.neg", "b.pos r1.a", "r1.b q.g", "q.g r2.a", "r2.b b.neg"]);
    const s = t.run(1);
    expect(s.parts.q.p).toBeGreaterThan(2.2);
    expect(titles(s)).toContain("MOSFET is getting hot");
    const late = t.run(120);
    expect(late.parts.q.burned).toBe(true);
    expect(titles(late)).toContain("MOSFET overheated");
  });

  it("loses its gate above 16 V", () => {
    const t = circuit({ b: ["battery9v"], c: ["battery9v"], r: ["resistor", { ohms: 1000 }], q: ["nmos"] }, ["b.pos c.neg", "c.pos q.g", "q.s b.neg", "b.pos r.a", "r.b q.d"]);
    expect(titles(t.run(0.05))).toContain("gate destroyed");
  });

  it("survives a relay coil's kick by breaking down, and asks for a diode", () => {
    const t = circuit({ b: ["batteryAA4"], k: ["relay"], q: ["nmos"], sw: ["button"], rp: ["resistor", { ohms: 1000 }] }, ["b.pos k.coila", "k.coilb q.d", "q.s b.neg", "b.pos sw.a1", "sw.b1 q.g", "q.g rp.a", "rp.b b.neg"]);
    t.press("sw");
    t.run(0.1);
    t.press();
    const s = t.run(0.1);
    expect(s.parts.q.burned).toBe(false);
    expect(titles(s)).toContain("Voltage spike from a coil");
    expect(titles(t.run(3))).not.toContain("Voltage spike");
  });
});

describe("example: motor speed", () => {
  it("the knob sets the speed, through the real sketch's PWM", () => {
    const t = example("mosfet");
    t.prop("pot1", "t", 1); // wiper at ground
    let s = t.run(0.8);
    expect(t.serial).toContain("Power: 0 %");
    expect(Math.abs(s.parts.mot.rpm!)).toBeLessThan(20);
    t.prop("pot1", "t", 0.5);
    s = t.run(1.5);
    const half = s.parts.mot.rpm!;
    t.prop("pot1", "t", 0);
    s = t.run(1.5);
    expect(s.parts.mot.rpm).toBeGreaterThan(5000);
    expect(half).toBeGreaterThan(1000);
    expect(half).toBeLessThan(s.parts.mot.rpm! * 0.8);
    expect(serious(s)).toEqual([]);
  });
});
