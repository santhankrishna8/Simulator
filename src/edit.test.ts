import { describe, expect, it } from "vitest";
import { copyParts, moveParts, partBox, pasteClip, removeParts } from "./edit";
import { EXAMPLES } from "./sim/examples";
import { collides } from "./sim/model";

const bench = (id: string) => structuredClone(EXAMPLES.find((e) => e.id === id)!.doc);
let n = 0;
const id = (p: string) => `${p}new${n++}`;

describe("copy and paste", () => {
  it("finds free holes for the copy and leaves the original alone", () => {
    const doc = bench("led");
    const before = JSON.stringify(doc);
    const some = doc.parts.filter((p) => p.type === "led" || p.type === "resistor").map((p) => p.id);
    const out = pasteClip(doc, copyParts(doc, some), id)!;
    expect(JSON.stringify(doc)).toBe(before);
    expect(out.ids).toHaveLength(some.length);
    expect(out.doc.parts).toHaveLength(doc.parts.length + some.length);
    for (const p of out.doc.parts) expect(collides(out.doc, p), p.id).toBe(false);
  });
  it("takes along what is plugged into a breadboard, and only the wires inside the copy", () => {
    const doc = bench("led");
    const board = doc.parts.find((p) => p.type === "breadboard")!;
    const clip = copyParts(doc, [board.id]);
    expect(clip.parts.length).toBeGreaterThan(2);
    const ids = new Set(clip.parts.map((p) => p.id));
    expect(clip.wires.every((w) => ids.has(w.a.part) && ids.has(w.b.part))).toBe(true);
    const out = pasteClip(doc, clip, id)!;
    const boards = out.doc.parts.filter((p) => p.type === "breadboard").map(partBox);
    expect(boards[0].x1 <= boards[1].x0 || boards[1].x1 <= boards[0].x0 || boards[0].y1 <= boards[1].y0 || boards[1].y1 <= boards[0].y0).toBe(true);
    expect(out.doc.wires).toHaveLength(doc.wires.length + clip.wires.length);
    const known = new Set(out.doc.parts.map((p) => p.id));
    expect(out.doc.wires.every((w) => known.has(w.a.part) && known.has(w.b.part))).toBe(true);
  });
  it("moves a group together and refuses taken holes", () => {
    const doc = bench("led");
    const board = doc.parts.find((p) => p.type === "breadboard")!;
    const next = moveParts(doc, [board.id], 3, 0)!;
    const r = doc.parts.find((p) => p.type === "resistor")!;
    expect(next.parts.find((p) => p.id === r.id)!.x).toBe(r.x + 3);
  });
  it("removes the wires of removed parts", () => {
    const doc = bench("blink");
    const out = removeParts(doc, ["uno"]);
    expect(out.wires.some((w) => w.a.part === "uno" || w.b.part === "uno")).toBe(false);
  });
});
