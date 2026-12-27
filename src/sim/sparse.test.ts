import { describe, expect, it } from "vitest";
import { factorSolve, makePlan } from "./sparse";
import type { Elem } from "./solver";
import { Engine } from "./engine";
import type { Doc } from "./model";

describe("sparse solver", () => {
  it("solves random networks as exactly as the full matrix would", () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let round = 0; round < 30; round++) {
      const nodes = 4 + Math.floor(rnd() * 30);
      const elems: Elem[] = [];
      for (let i = 1; i < nodes; i++) elems.push({ k: "R", a: i, b: Math.floor(rnd() * i), r: 1 });
      for (let i = 0; i < nodes; i++) elems.push({ k: "R", a: Math.floor(rnd() * nodes), b: Math.floor(rnd() * nodes), r: 1 });
      const plan = makePlan(nodes, elems);
      const n = plan.n;
      const A = new Float64Array(plan.size + 1);
      elems.forEach((_, i) => {
        const g = 0.001 + rnd() * 50, s = plan.slots[i];
        A[s[0]] += g; A[s[1]] += g; A[s[2]] -= g; A[s[3]] -= g;
      });
      for (let i = 0; i < n; i++) A[plan.diag[i]] += 1e-10;
      const want = Array.from({ length: n }, () => rnd() * 10 - 5);
      const b = new Float64Array(n);
      for (let s = 0; s < plan.size; s++) b[plan.rows[s]] += A[s] * want[plan.cols[s]];
      expect(factorSolve(plan, A, b)).toBe(true);
      want.forEach((x, i) => expect(b[i]).toBeCloseTo(x, 6));
    }
  });

  it("keeps up with a big bench", () => {
    const doc: Doc = { parts: [{ id: "b", type: "battery9v", x: 0, y: 0, rot: 0, props: {} }], wires: [] };
    for (let i = 0; i < 40; i++) {
      doc.parts.push({ id: `r${i}`, type: "resistor", x: 100 + i * 20, y: 100, rot: 0, props: { ohms: 1000 } }, { id: `l${i}`, type: "led", x: 100 + i * 20, y: 200, rot: 0, props: { color: "red" } });
      doc.wires.push(
        { id: `a${i}`, a: { part: "b", pin: "pos" }, b: { part: `r${i}`, pin: "a" }, color: "" },
        { id: `c${i}`, a: { part: `r${i}`, pin: "b" }, b: { part: `l${i}`, pin: "anode" }, color: "" },
        { id: `d${i}`, a: { part: `l${i}`, pin: "cathode" }, b: { part: "b", pin: "neg" }, color: "" },
      );
    }
    const engine = new Engine();
    const t = process.cpuUsage(); // CPU time, so a busy machine does not matter
    let s = engine.advance(doc, new Set(), 0.02);
    for (let i = 0; i < 14; i++) s = engine.advance(doc, new Set(), 0.02);
    // The full-matrix solver took about two seconds here; allow slow machines plenty of room.
    expect(process.cpuUsage(t).user / 1000).toBeLessThan(1200);
    for (let i = 0; i < 40; i++) expect(s.parts[`l${i}`].i).toBeCloseTo(s.parts.l0.i, 9);
    expect(s.parts.l0.i).toBeGreaterThan(0.005);
  });
});
