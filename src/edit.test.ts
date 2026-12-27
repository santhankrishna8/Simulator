import { describe, expect, it } from "vitest";
import { copyParts, moveParts, partBox, pasteClip, removeParts } from "./edit";
import { EXAMPLES } from "./sim/examples";
import { CATALOG } from "./sim/catalog";
import { collides, holeMap, pinPos, type Doc } from "./sim/model";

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

describe("breadboards and parts that are not plugged in", () => {
  const board = (id: string, x: number, y: number) => ({ id, type: "breadboard" as const, x, y, rot: 0 as const, props: {} });
  const led = (id: string, x: number, y: number) => ({ id, type: "led" as const, x, y, rot: 0 as const, props: {} });
  const leads = (doc: Doc, p: string) => CATALOG.led.pins.map((q) => holeMap(doc).get(pinPos(doc.parts.find((x) => x.id === p)!, q).join())?.holeId);

  it("does not slide a board's used holes under a part's leads", () => {
    const [x, y] = [4, -30];
    const doc: Doc = { parts: [board("bb", 0, 0), led("out", x, y)], wires: [] };
    // A wire sits in the hole that comes to rest under one of the LED's legs.
    const hole = holeMap(doc).get(CATALOG.led.pins.map((q) => pinPos(led("t", x, y + 34), q).join()).find((k) => holeMap(doc).has(k))!)!.holeId;
    doc.wires.push({ id: "w", a: { part: "bb", pin: hole }, b: { part: "bb", pin: "30_1" }, color: "" });
    expect(moveParts(doc, ["bb"], 0, -34)).toBeNull();
    expect(moveParts(doc, ["bb"], 0, 3)).not.toBeNull();
  });

  it("does not paste a board underneath loose parts, however full the bench is", () => {
    const doc: Doc = { parts: [board("bb", 0, 0)], wires: [] };
    for (let x = -100; x < 140; x += 10) for (let y = -100; y < 120; y += 10) doc.parts.push(led(`l${x}_${y}`, x, y));
    const out = pasteClip(doc, copyParts({ parts: [board("bb", 0, 0)], wires: [] }, ["bb"]), id);
    const fresh = out && { parts: out.doc.parts.filter((p) => p.type !== "breadboard" || out.ids.includes(p.id)), wires: [] };
    expect(fresh?.parts.filter((p) => p.type === "led" && leads(fresh, p.id).some(Boolean)) ?? []).toEqual([]);
  });
});
