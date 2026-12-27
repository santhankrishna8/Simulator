import type { Doc } from "@/sim/model";
import { arrange, type Arrangement } from "./layout";
import { buildNetlist, type Net, type Netlist } from "./netlist";
import { Router, tagRect, type Island, type RoutePin, type Seg, type Tag } from "./route";
import { flagRect, overlaps, shapeOf, textWidth, type Placed, type Rect, type Side } from "./symbols";

/** A power symbol: ground, or an arrow with the supply's name. */
export interface Flag { net: string; kind: "gnd" | "supply"; name: string; x: number; y: number; side: Side }

export interface Diagram {
  items: Placed[];
  wires: { net: string; seg: Seg }[];
  dots: { net: string; x: number; y: number }[];
  flags: Flag[];
  tags: (Tag & { name: string })[];
  nets: { id: string; name: string; kind: Net["kind"]; /** A pin to read the voltage from: "part.pin". */ probe: string; parts: string[]; /** Free spot for a reading, if there is one. */ at?: { x: number; y: number } }[];
  bounds: Rect;
  /** Power symbols drawn over something else. */
  clashes: number;
  /** How untidy it is; lower is better. */
  cost: number;
}

const grow = (r: Rect, by: number): Rect => ({ x0: r.x0 - by, y0: r.y0 - by, x1: r.x1 + by, y1: r.y1 + by });

export function buildDiagram(doc: Doc): Diagram {
  const list = buildNetlist(doc);
  const plan = arrange(list, (items) => finish(list, { items }).cost);
  return finish(list, plan);
}

/** Everything that follows from where the symbols are: wires, joints, power symbols and tags. */
function finish(list: Netlist, plan: Arrangement): Diagram {
  const { items, rails } = plan;
  const shapes = items.map(shapeOf);
  const bodies = shapes.map((s) => s.body);
  const letters = shapes.flatMap((s, i) => (items[i].box ? [] : s.labels.map((l) => l.rect)));
  const pinsOf = new Map<string, { pin: RoutePin; item: number }[]>();
  shapes.forEach((s, item) => {
    for (const p of s.pins) {
      if (!p.term.used) continue;
      const all = pinsOf.get(p.term.net) ?? [];
      all.push({ pin: { x: p.x, y: p.y, side: p.side }, item });
      pinsOf.set(p.term.net, all);
    }
  });

  let area: Rect = { x0: 0, y0: 0, x1: 0, y1: 0 };
  for (const r of [...bodies, ...letters]) area = { x0: Math.min(area.x0, r.x0), y0: Math.min(area.y0, r.y0), x1: Math.max(area.x1, r.x1), y1: Math.max(area.y1, r.y1) };
  area = grow({ x0: Math.floor(area.x0), y0: Math.floor(area.y0), x1: Math.ceil(area.x1), y1: Math.ceil(area.y1) }, 4);

  const flags: Flag[] = [];
  const tags: Diagram["tags"] = [];
  const soft = [...letters];
  const router = new Router(bodies, soft, area);
  for (const [net, pins] of pinsOf) for (const p of pins) router.addPin(net, p.pin);
  // Unwired leads: nothing may touch them.
  shapes.forEach((s, i) => s.pins.forEach((p, k) => !p.term.used && router.addPin(`open ${i} ${k}`, p)));

  const addFlag = (net: Net, pin: RoutePin) => {
    const flat = (net.kind === "gnd" && pin.side === "U") || (net.kind === "supply" && pin.side === "D");
    if (flat) tags.push({ net: net.id, name: net.name, x: pin.x, y: pin.y, side: pin.side });
    else flags.push({ net: net.id, kind: net.kind as Flag["kind"], name: net.name, x: pin.x, y: pin.y, side: pin.side });
    soft.push(flagRect(flat ? "tag" : (net.kind as "gnd"), pin.x, pin.y, pin.side, net.name));
  };

  // Rails first, as straight lines from each part.
  for (const net of list.nets.values()) {
    if (net.kind === "signal") continue;
    const pins = pinsOf.get(net.id) ?? [];
    const rail = rails && (net === rails.supply ? "U" : net === rails.ground ? "D" : null);
    const left: typeof pins = [];
    if (rail) {
      const y = rail === "U" ? area.y0 + 1 : area.y1 - 1;
      const on = pins.filter(({ pin }) => pin.side === rail && router.clear(net.id, { x0: pin.x, y0: pin.y, x1: pin.x, y1: y }));
      left.push(...pins.filter((p) => !on.includes(p)));
      if (on.length > 1) {
        const xs = on.map((p) => p.pin.x);
        const x0 = Math.min(...xs), x1 = Math.max(...xs);
        for (const { pin } of on) router.lay(net.id, { x0: pin.x, y0: pin.y, x1: pin.x, y1: y });
        router.lay(net.id, { x0, y0: y, x1, y1: y });
        // Name the rail: the supply's arrow at the battery's end, the ground symbol under the middle.
        if (rail === "U") addFlag(net, { x: x0, y, side: "U" });
        else addFlag(net, { x: x0, y, side: "D" });
      } else left.push(...on);
    } else left.push(...pins);
    // Neighbouring pins of one part share a symbol.
    const byItem = new Map<string, typeof pins>();
    for (const p of left) {
      const k = `${p.item} ${p.pin.side} ${p.pin.y}`;
      byItem.set(k, [...(byItem.get(k) ?? []), p]);
    }
    for (const group of byItem.values()) {
      group.sort((a, b) => a.pin.x - b.pin.x);
      const first = group[0].pin, last = group[group.length - 1].pin;
      const bar = { x0: first.x, y0: first.y, x1: last.x, y1: last.y };
      if (group.length > 1 && (first.side === "U" || first.side === "D") && router.clear(net.id, bar)) {
        router.lay(net.id, bar);
        addFlag(net, group[Math.floor((group.length - 1) / 2)].pin);
      } else for (const p of group) addFlag(net, p.pin);
    }
  }

  // Then signals, shortest first, as they have the least choice.
  const signals = [...list.nets.values()].filter((n) => n.kind === "signal").map((net) => {
    const pins = (pinsOf.get(net.id) ?? []).map((p) => p.pin);
    const xs = pins.map((p) => p.x), ys = pins.map((p) => p.y);
    return { net, pins, span: Math.max(...xs) - Math.min(...xs) + Math.max(...ys) - Math.min(...ys) };
  }).filter((s) => s.pins.length);
  signals.sort((a, b) => a.span - b.span || (a.net.id < b.net.id ? -1 : 1));
  const names: { net: Net; groups: Island[] }[] = [];
  for (const { net, pins } of signals) {
    const lost = router.route({ id: net.id, name: net.name, pins }, 110);
    if (lost.length) names.push({ net, groups: lost });
  }
  const segs = router.segments();
  const taken = [...bodies, ...soft];
  for (const { net, groups } of names) {
    for (const g of groups) {
      const t = router.tag(net.id, net.name, g, taken);
      tags.push({ ...t, name: net.name });
      taken.push(tagRect(t, net.name));
    }
  }

  const dots = router.dots([...flags, ...tags]);
  const extent = [...bodies, ...letters, ...segs.map(({ seg: s }) => ({ x0: Math.min(s.x0, s.x1), y0: Math.min(s.y0, s.y1), x1: Math.max(s.x0, s.x1), y1: Math.max(s.y0, s.y1) })),
    ...flags.map((f) => flagRect(f.kind, f.x, f.y, f.side, f.name)), ...tags.map((t) => tagRect(t, t.name)), ...shapes.flatMap((s) => s.pins.map((p) => ({ x0: p.x, y0: p.y, x1: p.x, y1: p.y })))];
  const bounds = extent.length ? extent.reduce((a, r) => ({ x0: Math.min(a.x0, r.x0), y0: Math.min(a.y0, r.y0), x1: Math.max(a.x1, r.x1), y1: Math.max(a.y1, r.y1) })) : { x0: 0, y0: 0, x1: 10, y1: 6 };

  // A free spot by each net's longest wire for a live reading.
  const lines = segs.map(({ seg: s }) => ({ x0: Math.min(s.x0, s.x1) - 0.1, y0: Math.min(s.y0, s.y1) - 0.1, x1: Math.max(s.x0, s.x1) + 0.1, y1: Math.max(s.y0, s.y1) + 0.1 }));
  const nets: Diagram["nets"] = [];
  const busy = [...taken, ...lines];
  for (const net of list.nets.values()) {
    const mine = segs.filter((s) => s.net === net.id).map((s) => s.seg).sort((a, b) => length(b) - length(a));
    const w = textWidth("0.00 mV", 10), spots: { x: number; y: number }[] = [];
    for (const s of mine.slice(0, 6)) {
      if (s.y0 === s.y1) for (const f of [0.5, 0.25, 0.75]) for (const dy of [-0.4, 1.2]) spots.push({ x: s.x0 + (s.x1 - s.x0) * f, y: s.y0 + dy });
      else for (const f of [0.5, 0.25, 0.75]) for (const dx of [1, -1]) spots.push({ x: s.x0 + dx * (w / 2 + 0.3), y: s.y0 + (s.y1 - s.y0) * f + 0.4 });
    }
    for (const p of pinsOf.get(net.id) ?? []) for (const [dx, dy] of [[1, -0.4], [-1, -0.4], [1, 1.2], [-1, 1.2]]) spots.push({ x: p.pin.x + dx * (w / 2 + 0.3), y: p.pin.y + dy });
    const at = net.kind === "gnd" ? undefined : spots.find((q) => {
      const r = { x0: q.x - w / 2, x1: q.x + w / 2, y0: q.y - 0.8, y1: q.y + 0.2 };
      return !busy.some((o) => overlaps(r, o));
    });
    if (at) busy.push({ x0: at.x - w / 2, x1: at.x + w / 2, y0: at.y - 0.8, y1: at.y + 0.2 });
    nets.push({ id: net.id, name: net.name, kind: net.kind, probe: `${net.terms[0].el.id}.${net.terms[0].term.id}`, parts: [...new Set(net.terms.map((t) => t.el.id))], at });
  }

  // A power symbol that ended up where nobody kept room for it.
  const marks = flags.map((f) => flagRect(f.kind, f.x, f.y, f.side, f.name));
  const clashes = marks.reduce((n, m, i) => n + [...bodies, ...letters, ...marks.slice(i + 1)].filter((r) => overlaps(m, r)).length, 0);

  const wire = segs.reduce((n, s) => n + length(s.seg), 0);
  const odd = items.filter((p) => (p.el.sym === "npn" || p.el.sym === "nmos") && (p.mirror || p.flip)).length;
  const cost = wire + segs.length * 3 + router.crossings * 12 + tags.length * 30 + clashes * 40 + odd * 14 + (bounds.x1 - bounds.x0 + bounds.y1 - bounds.y0) * 0.7;
  return { items, wires: segs, dots, flags, tags, nets, bounds, clashes, cost };
}

const length = (s: Seg) => Math.abs(s.x1 - s.x0) + Math.abs(s.y1 - s.y0);
