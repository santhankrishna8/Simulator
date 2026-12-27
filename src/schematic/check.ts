/**
 * Reads a drawn diagram the way a person would, for tests: only from where lines, joints and
 * symbols are, never from what the layout meant. Not used by the app itself.
 */
import type { Doc } from "@/sim/model";
import { buildNets } from "@/lessons/nets";
import { CATALOG } from "@/sim/catalog";
import type { Diagram } from "./diagram";
import { overlaps, shapeOf, type Rect } from "./symbols";

const pt = (x: number, y: number) => `${x},${y}`;

function sets() {
  const parent = new Map<string, string>();
  const find = (k: string): string => {
    while (parent.has(k)) k = parent.get(k)!;
    return k;
  };
  const join = (a: string, b: string) => {
    a = find(a);
    b = find(b);
    if (a !== b) parent.set(a, b);
  };
  return { find, join };
}

/** A list of connections, each as sorted "part.pin" names, that can be compared with `toEqual`. */
type Connections = string[];
const listed = (groups: Map<string, string[]>): Connections => [...groups.values()].filter((g) => g.length > 1).map((g) => g.sort().join(" ")).sort();

/** Legs joined inside the part itself; written out here so the drawing code is not checked against itself. */
const INSIDE: Record<string, string[][]> = {
  uno: [["gnd1", "gnd2", "gnd3"], ["a4", "sda"], ["a5", "scl"], ["5v", "ioref"]],
  sevenseg: [["com1", "com2"]],
  button: [["a1", "a2"], ["b1", "b2"]],
};

/** What is really connected: the bench's nets, plus joints inside parts. Unwired legs are left out. */
export function realConnections(doc: Doc): Connections {
  const nets = buildNets(doc), { find, join } = sets();
  const parts = doc.parts.filter((p) => p.type !== "breadboard");
  for (const p of parts) for (const g of INSIDE[p.type] ?? []) for (const pin of g) join(nets.net(p.id, g[0])!, nets.net(p.id, pin)!);
  const groups = new Map<string, string[]>();
  const alone = new Map<string, Set<string>>();
  for (const p of parts) {
    for (const pin of CATALOG[p.type].pins) {
      const net = find(nets.net(p.id, pin.id)!);
      groups.set(net, [...(groups.get(net) ?? []), `${p.id}.${pin.id}`]);
      const inside = (INSIDE[p.type] ?? []).find((g) => g.includes(pin.id))?.[0] ?? pin.id;
      alone.set(net, (alone.get(net) ?? new Set()).add(`${p.id}.${inside}`));
    }
  }
  // A net that never leaves one connection of one part is not wiring.
  for (const [net, ends] of alone) if (ends.size < 2) groups.delete(net);
  return listed(groups);
}

/** What the drawing says is connected. */
export function drawnConnections(d: Diagram): Connections {
  const { find, join } = sets();
  const segs = d.wires.map((w) => w.seg);
  const on = (s: { x0: number; y0: number; x1: number; y1: number }, x: number, y: number) =>
    s.x0 === s.x1 ? x === s.x0 && y >= Math.min(s.y0, s.y1) && y <= Math.max(s.y0, s.y1) : y === s.y0 && x >= Math.min(s.x0, s.x1) && x <= Math.max(s.x0, s.x1);
  segs.forEach((s, i) => {
    join(`w${i}`, pt(s.x0, s.y0));
    join(`w${i}`, pt(s.x1, s.y1));
  });
  const points: [number, number][] = [
    ...segs.flatMap((s): [number, number][] => [[s.x0, s.y0], [s.x1, s.y1]]),
    ...d.dots.map((p): [number, number] => [p.x, p.y]), ...d.flags.map((f): [number, number] => [f.x, f.y]), ...d.tags.map((t): [number, number] => [t.x, t.y]),
    ...d.items.flatMap((p) => shapeOf(p).pins.map((q): [number, number] => [q.x, q.y])),
  ];
  // Anything that ends on a wire touches it. Two wires that only cross do not.
  for (const [x, y] of points) segs.forEach((s, i) => on(s, x, y) && join(pt(x, y), `w${i}`));
  for (const f of [...d.flags, ...d.tags]) join(pt(f.x, f.y), `name ${f.name}`);
  const groups = new Map<string, string[]>();
  for (const p of d.items) for (const q of shapeOf(p).pins) {
    const net = find(pt(q.x, q.y));
    groups.set(net, [...(groups.get(net) ?? []), ...q.term.pins.map((id) => `${p.el.id}.${id}`)]);
  }
  // Two joined legs of one part, wired to nothing.
  for (const p of d.items) for (const q of shapeOf(p).pins) {
    const net = find(pt(q.x, q.y));
    if (groups.get(net)?.length === q.term.pins.length) groups.delete(net);
  }
  return listed(groups);
}

/** Everything about the drawing that a reader could trip over. */
export function faults(doc: Doc, d: Diagram): string[] {
  const out: string[] = [];
  const shapes = d.items.map((p) => ({ id: p.el.id, ...shapeOf(p) }));
  const real = doc.parts.filter((p) => p.type !== "breadboard").map((p) => p.id).sort();
  if (shapes.map((s) => s.id).sort().join() !== real.join()) out.push("a part is missing or drawn twice");
  shapes.forEach((a, i) => shapes.slice(i + 1).forEach((b) => overlaps(a.body, b.body) && out.push(`${a.id} overlaps ${b.id}`)));
  for (const { seg: s } of d.wires) {
    if (s.x0 !== s.x1 && s.y0 !== s.y1) out.push("a slanted wire");
    const r: Rect = { x0: Math.min(s.x0, s.x1) - 0.02, x1: Math.max(s.x0, s.x1) + 0.02, y0: Math.min(s.y0, s.y1) - 0.02, y1: Math.max(s.y0, s.y1) + 0.02 };
    for (const b of shapes) if (overlaps(r, b.body)) out.push(`a wire at ${pt(s.x0, s.y0)} runs through ${b.id}`);
  }
  const dots = new Set(d.dots.map((p) => pt(p.x, p.y)));
  const ends = new Map<string, number>();
  for (const { seg: s } of d.wires) for (const k of [pt(s.x0, s.y0), pt(s.x1, s.y1)]) ends.set(k, (ends.get(k) ?? 0) + 1);
  for (const [k, n] of ends) if (n > 2 && !dots.has(k)) out.push(`no dot where wires join at ${k}`);
  return out;
}
