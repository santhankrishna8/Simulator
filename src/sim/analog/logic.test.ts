import { describe, expect, it } from "vitest";
import { makeState, solve, type Elem } from "../solver";
import { gateModel } from "./active";
import { LOGIC } from "./logic";
import { circuit, example, serious, titles } from "./testbench";

const SUPPLY = ["b.pos u.vcc", "u.gnd b.neg"];
const gate = (fn: string, a: string, b: string) =>
  circuit({ b: ["batteryAA4"], u: ["logic", { fn }], r: ["resistor", { ohms: 1000 }] }, [...SUPPLY, `u.1a b.${a}`, `u.1b b.${b}`, "u.1y r.a", "r.b b.neg"]);

describe("logic gates", () => {
  it.each([["nand", "1110"], ["and", "0001"], ["or", "0111"], ["xor", "0110"]])("%s follows its truth table", (fn, want) => {
    let got = "";
    for (const a of ["neg", "pos"]) for (const b of ["neg", "pos"]) {
      const s = gate(fn, a, b).run(0.01);
      const v = s.volts["u.1y"];
      got += v > 5 ? "1" : v < 0.1 ? "0" : "?";
      expect(serious(s)).toEqual([]);
    }
    expect(got).toBe(want);
  });

  it("has an output resistance of about 45 ohms", () => {
    const s = gate("or", "pos", "pos").run(0.01);
    expect((s.volts["u.vcc"] - s.volts["u.1y"]) / (s.volts["u.1y"] / 1000)).toBeCloseTo(45, 0);
  });

  it("remembers: two NAND gates make a latch", () => {
    const pull = { ohms: 10_000 };
    const t = circuit(
      { b: ["batteryAA4"], u: ["logic", { fn: "nand" }], r1: ["resistor", pull], r2: ["resistor", pull], set: ["button"], clr: ["button"] },
      [...SUPPLY, "u.1y u.2a", "u.2y u.1b", "r1.a b.pos", "r1.b u.1a", "r2.a b.pos", "r2.b u.2b", "set.a1 u.1a", "set.b1 b.neg", "clr.a1 u.2b", "clr.b1 b.neg"],
    );
    const after = (id: string) => {
      t.press(id);
      t.run(0.05);
      t.press();
      return t.run(0.05).volts["u.1y"] > 3;
    };
    expect(after("set")).toBe(true);
    expect(after("clr")).toBe(false);
    expect(after("set")).toBe(true);
  });

  it("settles a chain in one step, never blocks on a ring, and needs no pivoting", () => {
    const m = gateModel(LOGIC.nand.law);
    const chain: Elem[] = [{ k: "V", a: 1, b: 0, v: 5, r: 0.5, part: "b" }, { k: "V", a: 2, b: 0, v: 0, r: 25, part: "s" }];
    for (let i = 2; i < 6; i++) chain.push({ k: "X", n: [i, i, i + 1, 1, 0], m, part: "u" });
    const st = makeState(chain);
    solve(7, chain, st, 2e-4);
    solve(7, chain, st, 2e-4);
    (chain[1] as { v: number }).v = 5;
    const v = solve(7, chain, st, 2e-4);
    expect([3, 4, 5, 6].map((n) => Math.round(v[n]))).toEqual([0, 5, 0, 5]);
    const ring: Elem[] = [chain[0], ...[[2, 3], [3, 4], [4, 2]].map(([a, y]): Elem => ({ k: "X", n: [a, a, y, 1, 0], m, part: "u" }))];
    const rs = makeState(ring);
    for (let k = 0; k < 50; k++) {
      solve(5, ring, rs, 2e-4);
      expect(rs.passes).toBeLessThan(25);
    }
    expect((st.dense ?? 0) + (rs.dense ?? 0)).toBe(0);
  });

  it("flickers and warns with a floating input, but not for gates left alone", () => {
    const t = gate("and", "pos", "pos");
    t.unwire("u", "1b");
    t.run(0.02);
    const seen = new Set<boolean>();
    let s = t.run(0.01);
    for (let k = 0; k < 30; k++) seen.add((s = t.engine.advance(t.doc, new Set(), 0.003)).volts["u.1y"] > 3);
    expect(seen.size).toBe(2);
    expect(titles(s)).toContain("Input 1B is floating");
    expect(titles(circuit({ b: ["batteryAA4"], u: ["logic"] }, SUPPLY).run(0.02))).not.toContain("floating");
  });

  it("warns about an in-between input, one above the supply, and too much load", () => {
    const mid = circuit({ b: ["batteryAA4"], u: ["logic"], p: ["pot", { ohms: 10000, t: 0.45 }] }, [...SUPPLY, "p.a b.pos", "p.b b.neg", "p.w u.1a", "u.1b b.pos"]).run(0.02);
    expect(titles(mid)).toContain("Input 1A is neither high nor low");
    const high = circuit({ b: ["batteryAA2"], c: ["battery9v"], u: ["logic"] }, [...SUPPLY, "c.neg b.neg", "c.pos u.1a", "u.1b b.pos"]).run(0.02);
    expect(titles(high)).toContain("Input 1A is outside the supply");
    const load = gate("or", "pos", "pos");
    load.prop("r", "ohms", 47);
    expect(titles(load.run(0.02))).toContain("logic chip is overloaded");
  });

  it("dies on 9 V or a reversed supply, and says when it has none", () => {
    expect(titles(circuit({ b: ["battery9v"], u: ["logic"] }, SUPPLY).run(0.05))).toContain("destroyed by too much voltage");
    expect(titles(circuit({ b: ["batteryAA4"], u: ["logic"] }, ["b.pos u.gnd", "u.vcc b.neg"]).run(0.05))).toContain("connected backwards");
    expect(titles(circuit({ b: ["batteryAA4"], u: ["logic"] }, ["u.gnd b.neg"]).run(0.05))).toContain("logic chip has no power");
  });

  it("example: XOR lights the LED for exactly one button", () => {
    const t = example("logic");
    const lit = (...ids: string[]) => {
      t.press(...ids);
      const s = t.run(0.05);
      expect(titles(s).replace("No current is flowing", "")).toBe("");
      return s.parts.led1.i > 0.004;
    };
    expect([lit(), lit("btn1"), lit("btn2"), lit("btn1", "btn2")]).toEqual([false, true, true, false]);
    t.prop("u1", "fn", "and");
    expect([lit("btn1"), lit("btn1", "btn2")]).toEqual([false, true]);
  });
});

describe("the examples for these parts", () => {
  it("have clean wiring", async () => {
    const { ANALOG_EXAMPLES } = await import("./examples");
    const { collides, occupiedHoles, holeMap, refPos } = await import("../model");
    expect(ANALOG_EXAMPLES).toHaveLength(7);
    for (const e of ANALOG_EXAMPLES) for (const p of e.doc.parts) expect(collides(e.doc, p), `${e.id}/${p.id}`).toBe(false);
    // One lead to a hole, wires included.
    for (const e of ANALOG_EXAMPLES) {
      const taken = occupiedHoles({ parts: e.doc.parts, wires: [] }), holes = holeMap(e.doc);
      for (const w of e.doc.wires) for (const end of [w.a, w.b]) {
        const at = String(refPos(e.doc, end));
        expect(at, `${e.id} ${end.pin}`).not.toBe("null");
        if (!holes.has(at)) continue;
        expect(taken.has(at), `${e.id} hole ${end.pin}`).toBe(false);
        taken.add(at);
      }
    }
  });
});
