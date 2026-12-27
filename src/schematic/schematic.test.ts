import { describe, expect, it } from "vitest";
import { LESSONS, solutionChain } from "@/lessons";
import { CATALOG, type PartDef } from "@/sim/catalog";
import { EXAMPLES } from "@/sim/examples";
import type { Doc } from "@/sim/model";
import { drawnConnections, faults, realConnections } from "./check";
import { buildDiagram } from "./diagram";
import { diagramSvg } from "./draw";
import { circuit, fuzz, part } from "./fuzz";
import { buildNetlist } from "./netlist";
import { overlaps, shapeOf } from "./symbols";

const check = (doc: Doc) => {
  const d = buildDiagram(doc);
  expect(faults(doc, d)).toEqual([]);
  expect(drawnConnections(d)).toEqual(realConnections(doc));
  return d;
};

describe("every bundled circuit is drawn as it is wired", () => {
  for (const e of EXAMPLES) {
    it(e.title, () => {
      const d = check(e.doc);
      expect(d.tags).toEqual([]);
      // Lettering stays clear of other parts too.
      const shapes = d.items.map(shapeOf);
      shapes.forEach((a, i) => shapes.forEach((b, j) => i !== j && a.labels.forEach((l) => expect(overlaps(l.rect, b.body), l.text).toBe(false))));
    });
  }
  for (const l of LESSONS) it(`lesson: ${l.title}`, () => solutionChain(l).forEach((s) => check(s.doc)));
});

describe("reads like a textbook", () => {
  const at = (doc: Doc) => {
    const d = check(doc);
    return Object.fromEntries(d.items.map((p) => [p.el.id, shapeOf(p).pins]));
  };

  it("puts a series chain in one line from the supply down to ground", () => {
    const p = at(EXAMPLES.find((e) => e.id === "motor")!.doc);
    expect(new Set([p.sw, p.m1, p.mot].flat().map((q) => q.x)).size).toBe(1);
    expect(p.sw[0].y).toBeLessThan(p.m1[0].y);
    expect(p.m1[0].y).toBeLessThan(p.mot[0].y);
  });

  it("draws supplies above and grounds below, with no crossings in the examples", () => {
    for (const e of EXAMPLES) {
      const d = buildDiagram(e.doc);
      for (const f of d.flags) expect(f.side).toBe(f.kind === "gnd" ? "D" : "U");
      const cross = d.wires.some((a) => d.wires.some((b) => a.net !== b.net && a.seg.y0 === a.seg.y1 && b.seg.x0 === b.seg.x1
        && b.seg.x0 > Math.min(a.seg.x0, a.seg.x1) && b.seg.x0 < Math.max(a.seg.x0, a.seg.x1) && a.seg.y0 > Math.min(b.seg.y0, b.seg.y1) && a.seg.y0 < Math.max(b.seg.y0, b.seg.y1)));
      expect(cross, e.id).toBe(false);
      expect(d.clashes, `${e.id}: a power symbol on top of something`).toBe(0);
    }
  });

  it("shows the emitter below the collector and the base on the left", () => {
    const [b, c, e] = at(EXAMPLES.find((x) => x.id === "transistor")!.doc).q1;
    expect(c.y).toBeLessThan(e.y);
    expect(b.x).toBeLessThan(c.x);
  });

  it("gives the same drawing every time", () => {
    for (const e of EXAMPLES) expect(diagramSvg(buildDiagram(structuredClone(e.doc)), "x")).toBe(diagramSvg(buildDiagram(e.doc), "x"));
  });
});

describe("circuits people get wrong", () => {
  it("keeps a battery's minus apart from the Arduino's ground when nobody joined them", () => {
    const doc = circuit([part("u", "uno"), part("b", "battery9v"), part("m", "motor")], ["b.pos-m.pos", "b.neg-m.neg"]);
    const list = buildNetlist(doc);
    expect([...list.nets.values()].map((x) => x.kind).sort()).toEqual(["signal", "supply"]);
    check(doc);
  });
  it("names two supplies of the same voltage differently", () => {
    const doc = circuit([part("b1", "battery9v"), part("b2", "battery9v"), part("r1", "resistor"), part("r2", "resistor")],
      ["b1.pos-r1.a", "b2.pos-r2.a", "b1.neg-r1.b", "b2.neg-r2.b", "b1.neg-b2.neg"]);
    const names = [...buildNetlist(doc).nets.values()].map((x) => x.name);
    expect(new Set(names).size).toBe(names.length);
    check(doc);
  });
  it("draws a short circuit, a part with both legs together and parts with nothing wired", () => {
    check(circuit([part("b", "battery9v"), part("r", "resistor"), part("d", "led"), part("q", "npn"), part("k", "relay"), part("o", "oled")], ["b.pos-b.neg", "r.a-r.b"]));
  });
  it("draws an empty bench", () => {
    const d = check({ parts: [part("bb", "breadboard")], wires: [] });
    expect(diagramSvg(d, "Empty")).toContain("<svg");
  });
});

describe("busier circuits", () => {
  it("a motor on a transistor with its diode, driven by an Arduino", () => {
    const d = check(circuit([part("u", "uno"), part("r", "resistor"), part("q", "npn"), part("m", "motor"), part("d", "diode"), part("b", "batteryAA4")],
      ["u.d9-r.a", "r.b-q.b", "q.e-u.gnd1", "q.c-m.neg", "m.pos-b.pos", "d.cathode-m.pos", "d.anode-m.neg", "b.neg-u.gnd2"]));
    expect(d.tags).toEqual([]);
  });
  it("two modules sharing the I²C pins, with pull-ups", () => {
    check(circuit([part("u", "uno"), part("o", "oled"), part("c", "rtc"), part("r1", "resistor"), part("r2", "resistor")],
      ["u.a4-o.sda", "u.a5-o.scl", "u.a4-c.sda", "u.a5-c.scl", "u.5v-o.vcc", "u.5v-c.vcc", "u.gnd1-o.gnd", "u.gnd2-c.gnd", "u.a4-r1.a", "u.a5-r2.a", "r1.b-u.5v", "r2.b-u.5v"]));
  });
  it("eight LEDs in a row", () => {
    const parts = [part("u", "uno")], wires: string[] = [];
    for (let i = 0; i < 8; i++) {
      parts.push(part(`r${i}`, "resistor"), part(`l${i}`, "led"));
      wires.push(`u.d${i + 2}-r${i}.a`, `r${i}.b-l${i}.anode`, `l${i}.cathode-u.gnd1`);
    }
    expect(check(circuit(parts, wires)).tags).toEqual([]);
  });
});

describe("parts it has never heard of", () => {
  const add = (type: string, pins: number, run: () => void) => {
    const def = { type, name: "Mystery gadget", category: "Input", blurb: "", box: { x: 0, y: 0, w: 1, h: 1 }, defaults: {}, props: [], learn: { what: "", wiring: "", limits: "" },
      pins: Array.from({ length: pins }, (_, i) => ({ id: `p${i}`, x: i, y: 0, label: `Pin ${i}` })) } as unknown as PartDef;
    (CATALOG as Record<string, PartDef>)[type] = def;
    try { run(); } finally { delete (CATALOG as Record<string, PartDef>)[type]; }
  };
  for (const pins of [1, 2, 3, 12]) {
    it(`become a labelled box: ${pins} pin${pins > 1 ? "s" : ""}`, () => add("mystery", pins, () => {
      const doc = circuit([part("u", "uno"), part("m", "mystery")], ["u.d2", "u.5v", "u.gnd1", ...Array.from({ length: 9 }, (_, i) => `u.d${i + 3}`)].slice(0, pins).map((a, i) => `${a}-m.p${i}`));
      expect(diagramSvg(check(doc), "x")).toContain("Mystery");
    }));
  }
});

describe("random wiring", () => {
  for (const board of [true, false]) {
    it(board ? "around an Arduino" : "around a battery", () => {
      for (let seed = 1; seed <= 120; seed++) {
        const doc = fuzz(board, seed);
        const d = buildDiagram(doc);
        expect(faults(doc, d), `seed ${seed}`).toEqual([]);
        expect(drawnConnections(d), `seed ${seed}`).toEqual(realConnections(doc));
      }
    });
  }
});
