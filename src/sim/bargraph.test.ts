import { describe, expect, it } from "vitest";
import { buildGuide } from "@/build/guide";
import type { Snapshot } from "./engine";
import { bench, exampleDoc, runExample, serious, titles } from "./outputs-bench";
import type { Doc, Part } from "./model";

const lit = (s: Snapshot) => Array.from({ length: 10 }, (_, i) => (s.parts.bar.channels![i + 1] > 0.3 ? 1 : 0)).join("");
const part = (type: Part["type"], id: string, x: number, props: Part["props"] = {}): Part => ({ id, type, x, y: 0, rot: 0, props });
/** A battery across one segment, through a resistor. */
function one(ohms: number, color = "red", from = "a4", to = "k4"): Doc {
  const ends = [["bat", "pos", "r", "a"], ["r", "b", "bar", from], ["bar", to, "bat", "neg"]];
  return {
    parts: [part("batteryAA4", "bat", 0), part("resistor", "r", 50, { ohms }), part("bargraph", "bar", 100, { color })],
    wires: ends.map(([p, q, r, s], i) => ({ id: `w${i}`, a: { part: p, pin: q }, b: { part: r, pin: s }, color: "#111111" })),
  };
}

describe("LED bar graph", () => {
  it("follows the knob from none to all ten", () => {
    const t = runExample("levelmeter");
    for (const [turn, want] of [[0, "0000000000"], [0.35, "1110000000"], [0.6, "1111110000"], [1, "1111111111"]] as const) {
      t.prop("pot1", "t", turn);
      const s = t.run(0.2);
      expect(lit(s), `knob ${turn}`).toBe(want);
      expect(serious(s)).toEqual([]);
    }
    const s = t.run(0.1);
    for (let i = 1; i <= 10; i++) expect(s.parts[`r${i}`].i, `segment ${i}`).toBeGreaterThan(0.006); // each has its own path
  });

  it("lights one segment alone, and a blue one needs more voltage", () => {
    const s = bench(one(330), null).run(0.1);
    expect(lit(s)).toBe("0001000000");
    expect(s.parts.bar.i).toBeCloseTo((6 - 1.9) / 330, 2);
    expect(bench(one(330, "blue"), null).run(0.1).parts.bar.i).toBeLessThan(s.parts.bar.i - 0.002);
  });

  it("burns out only the segment with no resistor, and can be replaced", () => {
    const t = bench(one(1), null);
    let s = t.run(1);
    expect(titles(s).join()).toMatch(/Bar graph segment: 4 burnt out/);
    expect(s.parts.bar.burned).toBe(true);
    t.engine.replace("bar");
    t.prop("r", "ohms", 330);
    s = t.run(0.1);
    expect(s.parts.bar.burned).toBe(false);
    expect(lit(s)).toBe("0001000000");
  });

  it("stays dark in backwards, and says so", () => {
    const s = bench(one(330, "red", "k4", "a4"), null).run(0.1);
    expect(lit(s)).toBe("0000000000");
    expect(titles(s)).toContain("The bar graph is in backwards");
  });

  it("is in the build guide", () => {
    const g = buildGuide(exampleDoc("levelmeter"));
    expect(g.bom.map((b) => b.name)).toContain("10-segment LED bar graph, green");
    expect(g.checks.join(" ")).toMatch(/turn it round/);
  });
});
