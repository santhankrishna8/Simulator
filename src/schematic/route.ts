import { DX, DY, OPPOSITE, overlaps, textWidth, type Rect, type Side } from "./symbols";

/**
 * Draws the wires: a cheapest-path search on the unit grid, which dislikes corners, crossings and
 * running over lettering. Wires never pass through a symbol, and where two different nets
 * cross they always do so straight over each other, so a crossing cannot be read as a joint.
 */

export interface Seg { x0: number; y0: number; x1: number; y1: number }
export interface RoutePin { x: number; y: number; side: Side }
export interface RouteNet { id: string; name: string; pins: RoutePin[]; }
export interface Tag { net: string; x: number; y: number; side: Side }

/** Pins of one net that are joined to each other but not to the rest of it. */
export interface Island { points: Set<number>; pins: RoutePin[] }

const SIDES: Side[] = ["R", "D", "L", "U"];
const KEY = 4096;
const where = (k: number) => ({ x: (k % KEY) - 1024, y: Math.floor(k / KEY) - 1024 });
const key = (x: number, y: number) => (y + 1024) * KEY + x + 1024;

interface Cell { net: string; /** Directions in which the wire leaves this point. */ ways: Set<Side> }

export class Router {
  cells = new Map<number, Cell>();
  /** Connections of symbols, by position. */
  pins = new Map<number, { net: string; sides: Side[] }>();
  crossings = 0;

  constructor(readonly bodies: Rect[], readonly soft: Rect[], readonly area: Rect) {}

  addPin(net: string, p: RoutePin) {
    const k = key(p.x, p.y), old = this.pins.get(k);
    if (old) old.sides.push(p.side);
    else this.pins.set(k, { net, sides: [p.side] });
  }

  blocked(x: number, y: number): boolean {
    return this.bodies.some((r) => x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1);
  }

  /** Lay a straight wire without searching. The caller has checked the way with `clear`. */
  lay(net: string, s: Seg) {
    const dx = Math.sign(s.x1 - s.x0), dy = Math.sign(s.y1 - s.y0);
    const side = SIDES.find((d) => DX[d] === dx && DY[d] === dy);
    for (let x = s.x0, y = s.y0; ; x += dx, y += dy) {
      const last = x === s.x1 && y === s.y1;
      if (!side) break;
      const first = x === s.x0 && y === s.y0;
      this.mark(net, x, y, [...(first ? [] : [OPPOSITE[side]]), ...(last ? [] : [side])]);
      if (last) break;
    }
  }

  /** Whether a straight wire of this net can run here: over no symbol, joint or other wire's length. */
  clear(net: string, s: Seg): boolean {
    const dx = Math.sign(s.x1 - s.x0), dy = Math.sign(s.y1 - s.y0);
    for (let x = s.x0, y = s.y0; ; x += dx, y += dy) {
      const start = x === s.x0 && y === s.y0;
      if (!start && this.blocked(x, y)) return false;
      const pin = this.pins.get(key(x, y));
      if (pin && pin.net !== net) return false;
      const cell = this.cells.get(key(x, y));
      const end = x === s.x1 && y === s.y1;
      if (cell && cell.net !== net && (start || end || !this.straight(cell, dx ? "R" : "D"))) return false;
      if (end) return true;
    }
  }

  /** Whether the wire at this point runs straight across the way we want to go. */
  straight(cell: Cell, going: Side): boolean {
    const across: Side[] = going === "R" || going === "L" ? ["U", "D"] : ["L", "R"];
    return cell.ways.size === 2 && across.every((s) => cell.ways.has(s));
  }

  /** Points where another net crosses belong to the first wire; only the second is counted. */
  over = new Map<number, Cell>();

  mark(net: string, x: number, y: number, ways: Side[]) {
    const k = key(x, y), cell = this.cells.get(k);
    if (cell && cell.net !== net) {
      this.crossings++;
      const c = this.over.get(k) ?? { net, ways: new Set<Side>() };
      for (const w of ways) c.ways.add(w);
      this.over.set(k, c);
      return;
    }
    const c = cell ?? { net, ways: new Set<Side>() };
    for (const w of ways) c.ways.add(w);
    this.cells.set(k, c);
  }

  /** Join all of a net's pins, or return the groups that could not be reached sensibly. */
  route(net: RouteNet, limit: number): Island[] {
    // Pins that already touch, or that a rail joins, start as one group.
    let groups: Island[] = [];
    const at = new Map<number, Island>();
    for (const p of net.pins) {
      const k = key(p.x, p.y);
      const g = at.get(k);
      if (g) g.pins.push(p);
      else {
        const made = { points: new Set([k]), pins: [p] };
        at.set(k, made);
        groups.push(made);
      }
    }
    while (groups.length > 1) {
      // Start with the group that has the shortest way to another.
      let best: { from: Island; path: { x: number; y: number }[]; cost: number } | null = null;
      for (const from of groups) {
        const targets = new Set<number>();
        for (const g of groups) if (g !== from) for (const p of g.points) targets.add(p);
        const found = this.search(net.id, from.points, targets, best?.cost ?? limit);
        if (found && (!best || found.cost < best.cost)) best = { from, ...found };
      }
      if (!best) break;
      const { from, path } = best;
      const end = path[path.length - 1];
      const into = groups.find((g) => g !== from && g.points.has(key(end.x, end.y)))!;
      for (let i = 1; i < path.length; i++) this.lay(net.id, { x0: path[i - 1].x, y0: path[i - 1].y, x1: path[i].x, y1: path[i].y });
      // Not where it crosses another net: a joint there would look like it joins both.
      for (const p of path) if (this.cells.get(key(p.x, p.y))?.net === net.id) into.points.add(key(p.x, p.y));
      for (const p of from.points) into.points.add(p);
      into.pins.push(...from.pins);
      groups = groups.filter((g) => g !== from);
    }
    return groups.length > 1 ? groups : [];
  }

  /** Dijkstra over (point, direction of travel). */
  search(net: string, from: Set<number>, targets: Set<number>, limit: number): { path: { x: number; y: number }[]; cost: number } | null {
    const { area } = this;
    const W = area.x1 - area.x0 + 1, H = area.y1 - area.y0 + 1;
    const n = W * H * 4;
    const dist = new Float32Array(n).fill(Infinity);
    const prev = new Int32Array(n).fill(-1);
    // Whole-number costs, so a list per cost is a complete priority queue.
    const queue: number[][] = [];
    const push = (state: number, cost: number, via: number) => {
      if (cost >= dist[state] || cost > limit) return;
      dist[state] = cost;
      prev[state] = via;
      (queue[cost] ??= []).push(state);
    };
    const id = (x: number, y: number, d: number) => ((y - area.y0) * W + (x - area.x0)) * 4 + d;
    const step = (x: number, y: number, d: number, cost: number, via: number, first: boolean) => {
      const side = SIDES[d];
      const nx = x + DX[side], ny = y + DY[side];
      if (nx < area.x0 || nx > area.x1 || ny < area.y0 || ny > area.y1) return;
      const k = key(nx, ny);
      const target = targets.has(k);
      if (!target && this.blocked(nx, ny)) return;
      const pin = this.pins.get(k);
      if (pin && pin.net !== net) return;
      const cell = this.cells.get(k);
      let c = cost + 1;
      if (cell && cell.net !== net) {
        if (this.over.has(k) || !this.straight(cell, side)) return;
        c += 9;
      }
      if (this.soft.some((r) => nx > r.x0 && nx < r.x1 && ny > r.y0 && ny < r.y1)) c += 7;
      // Leave and reach a symbol the way its connection points.
      if (first) {
        const start = this.pins.get(key(x, y));
        if (start && !start.sides.includes(side)) c += 2;
      }
      if (target && pin && !pin.sides.includes(OPPOSITE[side])) c += 2;
      push(id(nx, ny, d), c, via);
    };
    for (const k of from) {
      const x = (k % KEY) - 1024, y = Math.floor(k / KEY) - 1024;
      for (let d = 0; d < 4; d++) step(x, y, d, 0, -2 - k, true);
    }
    for (let cost = 0; cost < queue.length; cost++) {
      for (const s of queue[cost] ?? []) {
        if (dist[s] !== cost) continue;
        const d = s % 4, cellIndex = (s - d) / 4;
        const x = (cellIndex % W) + area.x0, y = Math.floor(cellIndex / W) + area.y0;
        const k = key(x, y);
        if (targets.has(k)) {
          const path = [{ x, y }];
          let cur = s;
          while (prev[cur] >= 0) {
            cur = prev[cur];
            const ci = Math.floor(cur / 4);
            path.push({ x: (ci % W) + area.x0, y: Math.floor(ci / W) + area.y0 });
          }
          const start = -prev[cur] - 2;
          path.push({ x: (start % KEY) - 1024, y: Math.floor(start / KEY) - 1024 });
          return { path: path.reverse(), cost };
        }
        if (from.has(k)) continue;
        const cell = this.cells.get(k);
        const crossing = cell && cell.net !== net;
        for (let e = 0; e < 4; e++) {
          if ((e + 2) % 4 === d) continue;
          if (crossing && e !== d) continue;
          step(x, y, e, cost + (e === d ? 0 : 4), s, false);
        }
      }
    }
    return null;
  }

  /** Where to hang a name tag for these pins: the spot that covers least, and the first of those. */
  tag(net: string, name: string, { pins, points }: Island, taken: Rect[]): Tag {
    const spots: Tag[] = [];
    for (const p of pins) spots.push({ net, x: p.x, y: p.y, side: p.side });
    for (const p of pins) for (const side of SIDES) spots.push({ net, x: p.x, y: p.y, side });
    for (const k of points) for (const side of SIDES) spots.push({ net, ...where(k), side });
    const marks = [...this.cells, ...this.pins].map(([k, c]) => ({ k, c, ...where(k) }));
    let best = spots[0], least = Infinity;
    for (const t of spots) {
      const r = tagRect(t, name), stem = key(t.x + DX[t.side], t.y + DY[t.side]);
      const inner = { x0: r.x0 + 0.1, x1: r.x1 - 0.1, y0: r.y0 + 0.1, y1: r.y1 - 0.1 };
      let bad = taken.filter((o) => overlaps(inner, o)).length * 10;
      for (const { k, c, x, y } of marks) {
        if (k === key(t.x, t.y)) bad += "ways" in c && c.ways.has(t.side) ? 5 : 0;
        else if (k === stem || (x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1)) bad += 2;
      }
      if (bad < least) [best, least] = [t, bad];
      if (!bad) break;
    }
    return best;
  }

  /** The wires as straight pieces, split wherever something joins. */
  segments(): { net: string; seg: Seg }[] {
    const out: { net: string; seg: Seg }[] = [];
    const waysAt = (net: string, k: number) => (this.cells.get(k)?.net === net ? this.cells.get(k) : this.over.get(k)?.net === net ? this.over.get(k) : undefined);
    const all: [number, Cell][] = [...this.cells, ...this.over];
    for (const [k, c] of all) {
      for (const side of ["R", "D"] as const) {
        const back = OPPOSITE[side];
        if (!c.ways.has(side)) continue;
        // Begin only where a straight piece begins.
        if (c.ways.has(back) && c.ways.size === 2 && !this.pins.has(k)) continue;
        const x0 = (k % KEY) - 1024, y0 = Math.floor(k / KEY) - 1024;
        let x = x0, y = y0;
        for (;;) {
          x += DX[side];
          y += DY[side];
          const at = waysAt(c.net, key(x, y));
          if (!at || !at.ways.has(side) || at.ways.size !== 2 || this.pins.has(key(x, y))) break;
        }
        out.push({ net: c.net, seg: { x0, y0, x1: x, y1: y } });
      }
    }
    return out;
  }

  /** Joints: three or more ways out of one point, counting the leads of symbols. */
  dots(extra: { x: number; y: number }[] = []): { net: string; x: number; y: number }[] {
    const out: { net: string; x: number; y: number }[] = [];
    const flags = new Map<number, number>();
    for (const e of extra) flags.set(key(e.x, e.y), (flags.get(key(e.x, e.y)) ?? 0) + 1);
    const points = new Set([...this.cells.keys(), ...this.pins.keys()]);
    for (const k of points) {
      const cell = this.cells.get(k), pin = this.pins.get(k);
      const count = (cell?.ways.size ?? 0) + (pin?.sides.length ?? 0) + (flags.get(k) ?? 0);
      if (count >= 3) out.push({ net: (cell ?? pin)!.net, x: (k % KEY) - 1024, y: Math.floor(k / KEY) - 1024 });
    }
    return out;
  }
}

export function tagRect(t: Tag, name: string): Rect {
  const w = textWidth(name, 11) + 1;
  if (t.side === "L" || t.side === "R") {
    const near = t.x + DX[t.side], far = near + DX[t.side] * w;
    return { x0: Math.min(near, far), x1: Math.max(near, far), y0: t.y - 0.8, y1: t.y + 0.8 };
  }
  const near = t.y + DY[t.side], far = near + DY[t.side] * 1.6;
  return { x0: t.x - w / 2, x1: t.x + w / 2, y0: Math.min(near, far), y1: Math.max(near, far) };
}
