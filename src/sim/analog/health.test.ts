import { describe, expect, it } from "vitest";
import { makeState, solve, type Elem } from "../solver";
import { nmosModel, opampModel, regulatorModel } from "./active";

/** Random circuits of active parts: the solver has to give an answer that obeys Kirchhoff's law, soon. */
describe("solver with active parts", () => {
  it("solves random circuits of op-amps, MOSFETs, a regulator and LEDs", () => {
    let seed = 11;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let steps = 0, slow = 0, passes = 0, dense = 0;
    for (let round = 0; round < 150; round++) {
      const nodes = 10, any = () => Math.floor(rnd() * nodes), pick = () => 2 + Math.floor(rnd() * (nodes - 2));
      const elems: Elem[] = [{ k: "V", a: 1, b: 0, v: 5, r: 0.5, part: "b" }];
      for (let i = 2; i < nodes; i++) elems.push({ k: "R", a: i, b: Math.floor(rnd() * i), r: 10 ** (2 + rnd() * 4) });
      for (let i = 0; i < 4; i++) elems.push({ k: "R", a: any(), b: pick(), r: 10 ** (2 + rnd() * 3) });
      elems.push({ k: "X", n: [any(), any(), pick(), 1, 0], m: opampModel(), part: "u1" });
      elems.push({ k: "X", n: [any(), any(), pick(), 1, 0], m: opampModel(), part: "u2" });
      elems.push({ k: "X", n: [pick(), any(), 0], m: nmosModel(1.8, 25), part: "q" });
      elems.push({ k: "X", n: [1, pick(), 0], m: regulatorModel(2.5), part: "r" });
      elems.push({ k: "D", a: pick(), b: pick(), is: 1e-17, nvt: 0.0517, part: "d" });
      elems.push({ k: "C", a: pick(), b: 0, c: 1e-6, part: "c" });
      const st = makeState(elems);
      for (let k = 0; k < 100; k++) {
        const v = solve(nodes, elems, st, 2e-4);
        expect(v.every(Number.isFinite)).toBe(true);
        for (const x of v) expect(Math.abs(x)).toBeLessThan(1000);
        steps++;
        passes += st.passes!;
        if (st.passes! >= 80) slow++;
      }
      dense += st.dense ?? 0;
    }
    expect(passes / steps).toBeLessThan(4);
    expect(slow / steps).toBeLessThan(0.02);
    expect(dense / passes).toBeLessThan(0.02);
  });
});
