/** Copying, pasting and moving groups of parts. Pure functions over the document. */
import { CATALOG } from "./sim/catalog";
import { collides, holeMap, occupiedHoles, partsOnBoard, pinPos, type Doc, type Part, type Wire } from "./sim/model";

export interface Clip {
  parts: Part[];
  /** Wires with both ends on copied parts. */
  wires: Wire[];
}

/** These parts, plus anything plugged into a breadboard among them. */
export function withRiders(doc: Doc, ids: Iterable<string>): Set<string> {
  const out = new Set(ids);
  for (const id of [...out]) {
    if (doc.parts.find((p) => p.id === id)?.type === "breadboard") partsOnBoard(doc, id).forEach((r) => out.add(r));
  }
  return out;
}

export function copyParts(doc: Doc, ids: Iterable<string>): Clip {
  const all = withRiders(doc, ids);
  return structuredClone({
    parts: doc.parts.filter((p) => all.has(p.id)),
    wires: doc.wires.filter((w) => all.has(w.a.part) && all.has(w.b.part)),
  });
}

interface Box { x0: number; y0: number; x1: number; y1: number }

/** The space a part takes up, in grid units, after rotation. */
export function partBox(p: Part): Box {
  const b = CATALOG[p.type].box;
  const c = [[b.x, b.y], [b.x + b.w, b.y + b.h]].map(([x, y]) => pinPos(p, { id: "", label: "", x, y }));
  return { x0: Math.min(c[0][0], c[1][0]), y0: Math.min(c[0][1], c[1][1]), x1: Math.max(c[0][0], c[1][0]), y1: Math.max(c[0][1], c[1][1]) };
}
const overlap = (a: Box, b: Box, dx: number, dy: number) => a.x0 + dx < b.x1 && a.x1 + dx > b.x0 && a.y0 + dy < b.y1 && a.y1 + dy > b.y0;

/**
 * Put a copy on the bench at the nearest offset where its leads land in free holes and, if
 * possible, it covers nothing. Returns null when there is no room.
 */
export function pasteClip(doc: Doc, clip: Clip, newId: (prefix: string) => string): { doc: Doc; ids: string[] } | null {
  if (!clip.parts.length) return null;
  const holes = holeMap(doc);
  const taken = occupiedHoles(doc);
  const mine = clip.parts.map(partBox);
  const loose = doc.parts.filter((p) => p.type !== "breadboard").map(partBox);
  const boards = doc.parts.filter((p) => p.type === "breadboard").map(partBox);
  // Leads may go into a breadboard, but a part too big to plug in should not lie across one.
  const seatable = clip.parts.map((p) => CATALOG[p.type].pins.some((pin) => holes.has(pinPos(p, pin).join(","))));
  const hits = (dx: number, dy: number) =>
    clip.parts.some((p) => p.type !== "breadboard" && CATALOG[p.type].pins.some((pin) => {
      const [x, y] = pinPos(p, pin);
      const key = `${x + dx},${y + dy}`;
      return holes.has(key) && taken.has(key);
    })) || clip.parts.some((p, i) => p.type === "breadboard" && boards.some((b) => overlap(mine[i], b, dx, dy))
      // A board pushed under parts lying on the bench would plug them in.
      || (p.type === "breadboard" && loose.some((b) => overlap(mine[i], b, dx, dy))));
  const covers = (dx: number, dy: number) =>
    mine.some((m, i) => loose.some((b) => overlap(m, b, dx, dy)) || (!seatable[i] && boards.some((b) => overlap(m, b, dx, dy))));

  const offsets: [number, number][] = [];
  for (let r = 1; r <= 80; r++) offsets.push([r, 0], [-r, 0], [0, r], [0, -r], [r, r]);
  const at = offsets.find(([dx, dy]) => !hits(dx, dy) && !covers(dx, dy)) ?? offsets.find(([dx, dy]) => !hits(dx, dy));
  if (!at) return null;

  const ids = new Map(clip.parts.map((p) => [p.id, newId("p")]));
  const parts = clip.parts.map((p) => ({ ...structuredClone(p), id: ids.get(p.id)!, x: p.x + at[0], y: p.y + at[1] }));
  const wires = clip.wires.map((w) => ({
    ...w, id: newId("w"), a: { part: ids.get(w.a.part)!, pin: w.a.pin }, b: { part: ids.get(w.b.part)!, pin: w.b.pin },
  }));
  return { doc: { parts: [...doc.parts, ...parts], wires: [...doc.wires, ...wires] }, ids: parts.map((p) => p.id) };
}

/** Move parts together, or return null if any lead would land in a taken hole. */
export function moveParts(doc: Doc, ids: Iterable<string>, dx: number, dy: number): Doc | null {
  const all = withRiders(doc, ids);
  const parts = doc.parts.map((p) => (all.has(p.id) ? { ...p, x: p.x + dx, y: p.y + dy } : p));
  const next = { ...doc, parts };
  // A moved board can also come up under the legs of a part that stays where it is.
  const boards = doc.parts.some((p) => p.type === "breadboard" && all.has(p.id));
  return parts.some((p) => (all.has(p.id) || (boards && !collides(doc, p))) && collides(next, p)) ? null : next;
}

export function removeParts(doc: Doc, ids: Iterable<string>): Doc {
  const gone = new Set(ids);
  return { parts: doc.parts.filter((p) => !gone.has(p.id)), wires: doc.wires.filter((w) => !gone.has(w.a.part) && !gone.has(w.b.part)) };
}
