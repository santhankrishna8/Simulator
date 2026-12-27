import { CATALOG } from "@/sim/catalog";
import type { Element, Net, Netlist, Terminal } from "./netlist";
import {
  DX, DY, LEN, OPPOSITE, TRI, boxTitle, flagRect, overlaps, shapeOf, textWidth,
  type BoxPin, type PinAt, type Placed, type Rect, type Side,
} from "./symbols";

/**
 * Decides where every symbol goes. The drawing grows from left to right along signals: something
 * wired to power hangs from the line (down to ground, or up to the supply), and anything between
 * two signals sits in the line. A box lines its pins up with what they connect to, so that most
 * wires are straight. Every placement looks for free space, so symbols never overlap, and the
 * router afterwards joins whatever is left.
 */

interface Chain {
  els: { el: Element; from: Terminal; to: Terminal }[];
  /** The net at the far end; undefined if that leg is not connected. */
  end?: Net;
}

const INF = 10_000;

class Sheet {
  items: Placed[] = [];
  /** Symbols and lettering. */
  solid: Rect[] = [];
  /** Lines already known to run there: symbols keep off them. */
  thin: Rect[] = [];
  /** Row on which each net leaves this sheet to the left. */
  rows = new Map<string, number>();

  free(solids: Rect[], thins: Rect[] = []): boolean {
    return !solids.some((r) => this.solid.some((s) => overlaps(r, s)) || this.thin.some((s) => overlaps(r, s)))
      && !thins.some((r) => this.solid.some((s) => overlaps(r, s)));
  }
  bounds(): Rect {
    const b = { x0: INF, y0: INF, x1: -INF, y1: -INF };
    for (const r of [...this.solid, ...this.thin]) {
      if (r.y0 < -INF / 2 || r.y1 > INF / 2) continue; // on its way to a rail
      b.x0 = Math.min(b.x0, r.x0); b.x1 = Math.max(b.x1, r.x1);
      b.y0 = Math.min(b.y0, r.y0); b.y1 = Math.max(b.y1, r.y1);
    }
    return b.x0 > b.x1 ? { x0: 0, y0: 0, x1: 0, y1: 0 } : b;
  }
  /** Take in everything from another sheet, moved, and seen in a mirror if asked. */
  merge(other: Sheet, dx: number, dy: number, mirror = false) {
    const rect = (r: Rect): Rect => {
      const m = mirror ? { ...r, x0: -r.x1, x1: -r.x0 } : r;
      return { x0: m.x0 + dx, x1: m.x1 + dx, y0: m.y0 + dy, y1: m.y1 + dy };
    };
    for (const p of other.items) this.items.push(moved(p, dx, dy, mirror));
    this.solid.push(...other.solid.map(rect));
    this.thin.push(...other.thin.map(rect));
  }
}

function moved(p: Placed, dx: number, dy: number, mirror: boolean): Placed {
  if (!mirror) return { ...p, x: p.x + dx, y: p.y + dy };
  const across = p.dir === "L" || p.dir === "R";
  return {
    ...p, y: p.y + dy, x: (p.box ? -p.x - p.box.w : -p.x) + dx,
    dir: across ? OPPOSITE[p.dir] : p.dir, mirror: !p.mirror,
  };
}

export interface LayoutOptions {
  /** Supply and ground are drawn as lines along the top and bottom instead of symbols. */
  rails?: { supply: Net; ground: Net };
}

class Layout {
  placed = new Set<string>();
  grown = new Set<string>();
  /** Nets that leave to the box this part of the drawing hangs from. */
  ports = new Set<string>();
  /** Where each net's line starts. */
  rowOf = new Map<string, { x: number; y: number }>();
  /** Draw chains flat, ground and all, because many are stacked above each other. */
  flat = false;

  /** Laying out one of several blocks that will stand above each other. */
  stacked = false;

  constructor(readonly list: Netlist, readonly opts: LayoutOptions, readonly variant = 0) {}

  net(t: Terminal): Net | undefined {
    return t.used ? this.list.nets.get(t.net) : undefined;
  }

  fork(variant: number): Layout {
    const f = new Layout(this.list, this.opts, variant);
    f.placed = new Set(this.placed);
    f.grown = new Set(this.grown);
    f.ports = new Set(this.ports);
    return f;
  }

  /* ---------- chains ---------- */

  /** Follow two-ended parts from a net for as long as nothing else joins in. */
  chain(el: Element, from: Terminal): Chain {
    const els: Chain["els"] = [];
    const seen = new Set<string>();
    let cur = el, term = from;
    for (;;) {
      const to = cur.terms[0] === term ? cur.terms[1] : cur.terms[0];
      els.push({ el: cur, from: term, to });
      seen.add(cur.id);
      const end = this.net(to);
      if (!end || end.kind !== "signal" || end.terms.length !== 2) return { els, end };
      const next = end.terms.find((t) => t.term !== to)!;
      if (next.el.kind !== "two" || seen.has(next.el.id) || this.placed.has(next.el.id)) return { els, end };
      cur = next.el;
      term = next.term;
    }
  }

  /** Which way a chain hangs: down to ground, up to a supply, or neither. */
  hangs(c: Chain): Side | null {
    if (!c.end || c.end.kind === "gnd") return "D";
    return c.end.kind === "supply" ? "U" : null;
  }

  /* ---------- putting things down ---------- */

  /** Everything a placed symbol needs to itself, including its power symbols or the way to a rail. */
  claims(sheet: Sheet, p: Placed): { solid: Rect[]; thin: Rect[] } {
    const s = shapeOf(p);
    const solid = [s.body, ...s.labels.map((l) => l.rect)];
    if (p.box) {
      solid.length = 1; // its lettering is inside
      solid[0] = { x0: s.body.x0 - 0.5, x1: s.body.x1 + 0.5, y0: s.body.y0 - 0.5, y1: s.body.y1 + 0.5 };
    }
    const thin: Rect[] = [];
    for (const pin of s.pins) {
      // The lead between the body and the connection.
      const bx = pin.x - DX[pin.side], by = pin.y - DY[pin.side];
      thin.push({ x0: Math.min(pin.x, bx) - 0.1, x1: Math.max(pin.x, bx) + 0.1, y0: Math.min(pin.y, by) - 0.1, y1: Math.max(pin.y, by) + 0.1 }, { x0: pin.x - 0.4, x1: pin.x + 0.4, y0: pin.y - 0.4, y1: pin.y + 0.4 });
      const net = this.net(pin.term);
      // A box's pins need a way out.
      if (p.box && net?.kind === "signal") thin.push({ x0: Math.min(pin.x, pin.x + DX[pin.side] * 1.5), x1: Math.max(pin.x, pin.x + DX[pin.side] * 1.5), y0: pin.y - 0.1, y1: pin.y + 0.1 });
      if (!net || net.kind === "signal") continue;
      const rail = this.railWay(net, pin);
      const open = rail && !sheet.solid.some((r) => overlaps(r, rail));
      if (open) thin.push(rail);
      // Blocks above or below may yet cut this one off from the rail, so it keeps room for a symbol too.
      if (!open || this.stacked) solid.push(flagRect(net.kind, pin.x, pin.y, pin.side, net.name));
    }
    return { solid, thin };
  }

  railWay(net: Net, pin: PinAt): Rect | null {
    const { rails } = this.opts;
    if (!rails) return null;
    if (net === rails.supply && pin.side === "U") return { x0: pin.x - 0.3, x1: pin.x + 0.3, y0: -INF, y1: pin.y };
    if (net === rails.ground && pin.side === "D") return { x0: pin.x - 0.3, x1: pin.x + 0.3, y0: pin.y, y1: INF };
    return null;
  }

  put(sheet: Sheet, items: Placed[]) {
    for (const p of items) {
      const c = this.claims(sheet, p);
      sheet.items.push(p);
      sheet.solid.push(...c.solid);
      sheet.thin.push(...c.thin);
      this.placed.add(p.el.id);
    }
  }

  /** Whether no connection would land on one that belongs to a different net. */
  apart(sheet: Sheet, items: Placed[]): boolean {
    const there = sheet.items.flatMap((p) => shapeOf(p).pins);
    return !items.some((p) => shapeOf(p).pins.some((a) => there.some((b) => a.x === b.x && a.y === b.y && !(a.term.used && b.term.used && a.term.net === b.term.net))));
  }

  /** Put a group down at the first free spot, trying further along `step` each time. */
  fit(sheet: Sheet, make: (dx: number, dy: number) => Placed[], step: "x" | "y"): { items: Placed[]; d: number } {
    const attempt = (dx: number, dy: number) => {
      const items = make(dx, dy);
      const claims = items.map((p) => this.claims(sheet, p));
      if (!claims.every((c) => sheet.free(c.solid, c.thin)) || !this.apart(sheet, items)) return null;
      this.put(sheet, items);
      return items;
    };
    for (let d = 0; d < 150; d++) {
      const items = step === "x" ? attempt(d, 0) : attempt(0, d);
      if (items) return { items, d };
    }
    // Nothing free that way: somewhere below everything, clear of the lines down to ground.
    const y = Math.ceil(sheet.bounds().y1) + 8;
    for (let d = 0; d < 400; d++) {
      const items = attempt(d % 20, y + Math.floor(d / 20) * 2);
      if (items) return { items, d: 0 };
    }
    const items = make(400, y);
    this.put(sheet, items);
    return { items, d: 0 };
  }

  /** A chain laid out from (x, y), the first `across` parts sideways and the rest up or down. */
  run(c: Pick<Chain, "els">, x: number, y: number, across: number, dir: Side): Placed[] {
    const row: Placed[] = [], column: Placed[] = [];
    c.els.forEach(({ el, from }, i) => {
      const d: Side = i < across ? "R" : dir;
      const forward = el.terms[0] === from;
      const nx = x + DX[d] * LEN, ny = y + DY[d] * LEN;
      (i < across ? row : column).push({ el, x: forward ? x : nx, y: forward ? y : ny, dir: forward ? d : OPPOSITE[d], mirror: false, flip: false });
      x = nx;
      y = ny;
    });
    if (!row.length || !column.length) return [...row, ...column];
    // Wide symbols need a little more room to turn the corner.
    const rects = (p: Placed) => { const s = shapeOf(p); return [s.body, ...s.labels.map((l) => l.rect)]; };
    const before = row.flatMap(rects);
    let dx = 0;
    while (dx < 8 && column.some((p) => rects({ ...p, x: p.x + dx }).some((r) => before.some((b) => overlaps(r, b))))) dx++;
    return [...row, ...column.map((p) => ({ ...p, x: p.x + dx }))];
  }

  line(sheet: Sheet, x0: number, x1: number, y: number) {
    if (x1 > x0) sheet.thin.push({ x0, x1, y0: y - 0.3, y1: y + 0.3 });
  }

  /* ---------- growing along a net ---------- */

  /** Parts still to be placed on a net. */
  waiting(net: Net) {
    return net.terms.filter((t, i, all) => !this.placed.has(t.el.id) && all.findIndex((o) => o.el === t.el) === i);
  }

  /** Chains and cores that hang from the net, up or down. Returns how far right the line now reaches. */
  hang(sheet: Sheet, net: Net, x: number, y: number, face: Side, keep = 0): number {
    let cx = x;
    const next: Record<"U" | "D", number> = { U: x, D: x };
    // A relay is wide and has more attached to its contacts, so it goes last.
    const todo = this.waiting(net).filter((t) => t.el.kind === "two");
    const chains = todo.map((t) => this.chain(t.el, t.term)).filter((c) => this.hangs(c));
    // Leave the last long chain to be drawn along the line, with only its end hanging.
    chains.sort((a, b) => a.els.length - b.els.length);
    const stay = face === "R" ? chains.slice(0, Math.max(0, chains.length - keep)) : chains;
    for (const c of stay) {
      if (c.els.some((e) => this.placed.has(e.el.id))) continue;
      const dir = this.hangs(c) as "U" | "D";
      const from = next[dir];
      const { d } = this.fit(sheet, (dx) => this.run(c, from + dx, y, 0, dir), "x");
      next[dir] = from + d + 1;
      cx = Math.max(cx, from + d);
    }
    this.line(sheet, x, cx, y);
    return cx;
  }

  /** Place everything attached to a net whose line starts at (x, y) and runs right. */
  grow(sheet: Sheet, net: Net, x: number, y: number, face: Side, taken = false): void {
    if (this.grown.has(net.id)) return;
    this.grown.add(net.id);
    if (!this.rowOf.has(net.id)) this.rowOf.set(net.id, { x, y });

    const two = this.waiting(net).filter((t) => t.el.kind === "two").map((t) => this.chain(t.el, t.term));
    const others = this.waiting(net).filter((t) => t.el.kind !== "two");
    const long = two.filter((c) => this.hangs(c) && (c.els.length > 1 || this.flat));
    const onward = two.filter((c) => !this.hangs(c));
    // With nothing else on the line, a resistor and LED go along it and then down, like an elbow.
    const elbow = face === "R" && !taken && long.length > 0 && !others.length && !onward.length;
    let cx = this.hang(sheet, net, x, y, face, elbow ? 1 : 0);

    let busy = taken;
    const row = () => (cx > x ? cx + 2 : cx);
    if (elbow) {
      const c = this.chain(long[long.length - 1].els[0].el, long[long.length - 1].els[0].from);
      const dir = this.hangs(c)!;
      const from = row();
      const { items } = this.fit(sheet, (dx) => this.run(c, from + dx, y, this.flat ? c.els.length : c.els.length - 1, dir), "x");
      this.line(sheet, x, items[0].x, y);
      return;
    }

    for (const t of others) {
      if (this.placed.has(t.el.id)) continue;
      const from = row();
      // The first one carries on along the line; the rest go below, and the router joins them.
      const step = busy ? "y" : "x";
      if (t.el.kind === "tri") cx = Math.max(cx, this.tri(sheet, t.el, t.term, from, y, face, step));
      else if (t.el.kind === "relay") cx = Math.max(cx, this.relay(sheet, t.el, t.term, from, y, face));
      else cx = Math.max(cx, this.boxOnLine(sheet, t.el, net, from + 1, y, step));
      if (step === "x") this.line(sheet, x, Math.min(cx, from + 60), y);
      busy = true;
    }
    for (const c of onward) {
      if (c.els.some((e) => this.placed.has(e.el.id))) continue;
      const end = c.end!;
      if (this.ports.has(end.id) && this.ports.has(net.id)) continue; // drawn between the two rows later
      const known = this.rowOf.get(end.id);
      if (known) {
        const dir: Side = known.y < y ? "U" : "D";
        this.fit(sheet, (dx) => this.run(c, cx + dx, y, 0, dir), "x");
        continue;
      }
      const from = Math.max(row(), x);
      const { items, d } = this.fit(sheet, (dx, dy) => this.run(c, from + dx, y + dy, c.els.length, "D"), busy ? "y" : "x");
      if (!busy) this.line(sheet, x, items[0].x, y);
      const ey = busy ? y + d : y, ex = from + (busy ? 0 : d) + c.els.length * LEN;
      busy = true;
      this.grow(sheet, end, ex, ey, "R");
      cx = Math.max(cx, from);
    }
  }

  /** A transistor, knob or two-way switch, reached at any of its three ends. */
  tri(sheet: Sheet, el: Element, via: Terminal, x: number, y: number, face: Side, step: "x" | "y"): number {
    const [side, a, b] = el.terms;
    const kind = (t: Terminal) => this.net(t)?.kind;
    let flip = kind(a) === "gnd" || kind(b) === "supply";
    // Ends that can be swapped follow the direction the drawing is going in.
    if (!isTransistor(el) && via !== side && (face === "D" || face === "U")) flip = (via === b) === (face === "D");
    const upper = flip ? b : a;
    const mirror = via !== side;
    const ox = via === side ? x : x + TRI, oy = via === side ? y : via === upper ? y + TRI : y - TRI;
    // Reached from its side, leave a little line to see the connection by.
    const { items } = this.fit(sheet, (dx, dy) => [{ el, x: ox + dx, y: oy + dy, dir: "R", mirror, flip }], step);
    const pins = shapeOf(items[0]).pins;
    for (const pin of [...pins].sort((p, q) => p.y - q.y)) {
      const n = this.net(pin.term);
      if (pin.term !== via && n?.kind === "signal") this.grow(sheet, n, pin.x, pin.y, pin.side === "L" ? "R" : pin.side);
    }
    return Math.max(...pins.map((p) => p.x));
  }

  relay(sheet: Sheet, el: Element, via: Terminal, x: number, y: number, face: Side): number {
    const [ca, cb, com, nc, no] = el.terms;
    const kind = (t: Terminal) => this.net(t)?.kind;
    const flip = kind(com) === "gnd" || kind(nc) === "supply" || kind(no) === "supply";
    // The coil's positive end goes to the top.
    let swap = kind(cb) === "supply" || kind(ca) === "gnd";
    if (via === ca || via === cb) {
      const other = via === ca ? cb : ca;
      const viaTop = kind(other) === "gnd" || (kind(other) !== "supply" && face !== "U");
      swap = (via === cb) === viaTop;
    }
    const probe: Placed = { el, x: 0, y: 0, dir: "D", mirror: false, flip, swap };
    const at = shapeOf(probe).pins.find((p) => p.term === via)!;
    const { items } = this.fit(sheet, (dx) => [{ ...probe, x: x - at.x + dx, y: y - at.y }], "x");
    const pins = shapeOf(items[0]).pins;
    // Furthest right first: what hangs from the outer contact must not block the inner one.
    for (const pin of [...pins].sort((p, q) => q.x - p.x)) {
      const n = this.net(pin.term);
      if (pin.term !== via && n?.kind === "signal") this.grow(sheet, n, pin.x, pin.y, pin.side);
    }
    return items[0].x;
  }

  /* ---------- boxes ---------- */

  /** Sizes a box around the rows chosen for its side pins. Rows are relative to the box's top. */
  boxOf(el: Element, left: { term: Terminal; at: number }[], right: { term: Terminal; at: number }[]): Placed["box"] {
    const top = el.terms.filter((t) => this.net(t)?.kind === "supply");
    const bottom = el.terms.filter((t) => this.net(t)?.kind === "gnd");
    const wide = (ts: { term: Terminal }[]) => Math.max(0, ...ts.map((t) => textWidth(t.term.label, 11) + 0.6));
    const pitch = 4;
    const title = Math.max(...boxTitle(el).map((t) => textWidth(t, 13)));
    let w = Math.ceil(Math.max(wide(left) + wide(right) + title + 1.6, Math.max(top.length, bottom.length) * pitch, 6));
    if (w % 2) w++;
    const lowest = Math.max(0, ...left.map((r) => r.at), ...right.map((r) => r.at));
    const h = Math.max(lowest + 2, 5 + (top.length ? 1 : 0) + (bottom.length ? 1 : 0)) + (bottom.length && lowest > 2 ? 1 : 0);
    const spread = (ts: Terminal[], side: Side): BoxPin[] => ts.map((term, i) => ({ term, side, at: Math.round(w / 2 + (i - (ts.length - 1) / 2) * pitch) }));
    return {
      w, h,
      pins: [
        ...left.map((r): BoxPin => ({ term: r.term, side: "L", at: r.at })), ...right.map((r): BoxPin => ({ term: r.term, side: "R", at: r.at })),
        ...spread(top, "U"), ...spread(bottom, "D"),
      ],
    };
  }

  signals(el: Element): { term: Terminal; net: Net }[] {
    return el.terms.map((term) => ({ term, net: this.net(term)! })).filter((t) => t.net?.kind === "signal");
  }

  /** First row under a box's top edge: clear of the supply names inside it. */
  headroom(el: Element) {
    return el.terms.some((t) => this.net(t)?.kind === "supply") ? 3 : 2;
  }

  /** Puts a box down with some pins on the left, then draws what its other pins lead to on the right. */
  placeBox(sheet: Sheet, el: Element, left: { term: Terminal; at: number }[], x: number, y: number, step: "x" | "y") {
    this.placed.add(el.id);
    const used = new Set(left.map((l) => l.term));
    const side = this.sideBlocks(this.signals(el).filter((s) => !used.has(s.term)), this.headroom(el));
    const box = this.boxOf(el, left, side.pins)!;
    const w = box.w;
    const make = (dx: number, dy: number): Placed => ({ el, x: x + dx, y: y + dy, dir: "R", mirror: false, flip: false, box });
    let at = make(0, 0);
    const under = Math.ceil(sheet.bounds().y1) + 8;
    for (let d = 0; d < 700; d++) {
      // Nothing free that way after 300 tries: somewhere below everything.
      at = d >= 300 ? make(d % 20, under - y + Math.floor((d - 300) / 20) * 2) : step === "x" ? make(d, 0) : make(0, d);
      const c = this.claims(sheet, at);
      const moveBlocks = side.sheet.solid.map((r) => ({ x0: r.x0 + at.x + w, x1: r.x1 + at.x + w, y0: r.y0 + at.y, y1: r.y1 + at.y }));
      if (sheet.free([...c.solid, ...moveBlocks], c.thin) && this.apart(sheet, [at])) break;
    }
    this.put(sheet, [at]);
    sheet.merge(side.sheet, at.x + w, at.y);
    for (const [id, r] of side.rowOf) this.rowOf.set(id, { x: r.x + at.x + w, y: r.y + at.y });
    return at;
  }

  /** A box met while following a line: any of its pins whose line is known already go on the left. */
  boxOnLine(sheet: Sheet, el: Element, via: Net, x: number, y: number, step: "x" | "y"): number {
    const sig = this.signals(el);
    const left = sig.filter((s) => s.net === via || this.rowOf.has(s.net.id) || this.ports.has(s.net.id));
    const rowY = (n: Net) => this.rowOf.get(n.id)?.y ?? INF;
    left.sort((a, b) => rowY(a.net) - rowY(b.net));
    const first = this.headroom(el);
    const rows = left.map((s, i) => ({ term: s.term, at: first + i * 2 }));
    const at = rows[left.findIndex((s) => s.net === via)]?.at ?? first;
    return this.placeBox(sheet, el, rows, x, y - at, step).x;
  }

  /** Lay out everything reached from one side of a box, one block above the other. */
  sideBlocks(pins: { term: Terminal; net: Net }[], first: number) {
    const sheet = new Sheet();
    const rows: { term: Terminal; at: number }[] = [];
    pins = [...pins].sort((a, b) => a.term.label.localeCompare(b.term.label, "en", { numeric: true }));
    const rowOf = new Map<string, { x: number; y: number }>();
    const groups = this.groups(pins.map((p) => p.net)), outer = this.stacked;
    for (const group of groups) {
      this.stacked = outer || groups.length > 1;
      const u = this.unit(group);
      this.stacked = outer;
      this.stack(sheet, u.sheet, u.ports, first, rowOf, u.rowOf);
      // Keep the next row for a second pin on the same line.
      for (const n of group) {
        const more = pins.filter((p) => p.net === n).length - 1, y = rowOf.get(n.id)?.y;
        if (more > 0 && y !== undefined) sheet.thin.push({ x0: 0, x1: 2, y0: y, y1: y + more * 2 + 0.3 });
      }
    }
    let bottom = Math.max(first - 2, ...[...rowOf.values()].map((r) => r.y));
    for (const p of pins) {
      let y = rowOf.get(p.net.id)?.y;
      const free = (at: number) => at >= first && !rows.some((r) => Math.abs(r.at - at) < 2) && ![...rowOf].some(([id, r]) => id !== p.net.id && Math.abs(r.y - at) < 2)
        && sheet.free([], [{ x0: 0, x1: 2, y0: at - 0.3, y1: at + 0.3 }]);
      // A second pin on the same line goes next to the first, if there is room.
      if (y !== undefined && rows.some((r) => r.at === y)) y = [y + 2, y - 2].find(free);
      if (y !== undefined) bottom = Math.max(bottom, y);
      if (y === undefined) y = bottom = Math.max(bottom + 2, first);
      rows.push({ term: p.term, at: y });
    }
    return { sheet, pins: rows, rowOf };
  }

  /** Add a block under what is there, with its first row no higher than `first`. */
  stack(sheet: Sheet, block: Sheet, ports: Map<string, number>, first: number, rowOf: Map<string, { x: number; y: number }>, inner: Map<string, { x: number; y: number }>) {
    const b = block.bounds();
    const rows = [...ports.values()];
    const top = Math.min(0, ...rows);
    const empty = !sheet.items.length;
    const dy = Math.ceil(empty ? first - top : Math.max(sheet.bounds().y1 + 1 - b.y0, Math.max(...[...rowOf.values()].map((r) => r.y), first - 2) + 2 - top));
    // Something may have grown back towards the box: keep it clear.
    const dx = Math.max(0, Math.ceil(1 - b.x0));
    sheet.merge(block, dx, dy);
    for (const [id, r] of inner) rowOf.set(id, { x: r.x + dx, y: r.y + dy });
    for (const [id, y] of ports) rowOf.set(id, { x: 0, y: y + dy });
  }

  /** Splits nets into sets that have nothing to do with each other, apart from power. */
  groups(nets: Net[]): Net[][] {
    const left = [...new Set(nets)];
    const out: Net[][] = [];
    while (left.length) {
      const reach = this.reach([left[0]]);
      const group = left.filter((n) => reach.nets.has(n.id));
      out.push(group);
      for (const n of group) left.splice(left.indexOf(n), 1);
    }
    return out;
  }

  /** Unplaced parts connected to these nets by signals, and the nets between them. */
  reach(from: Net[]): { nets: Set<string>; els: Set<Element> } {
    const nets = new Set(from.map((n) => n.id));
    const els = new Set<Element>();
    const queue = [...from];
    while (queue.length) {
      const n = queue.pop()!;
      for (const { el } of n.terms) {
        if (this.placed.has(el.id) || els.has(el)) continue;
        els.add(el);
        for (const s of this.signals(el)) if (!nets.has(s.net.id)) {
          nets.add(s.net.id);
          queue.push(s.net);
        }
      }
    }
    return { nets, els };
  }

  /* ---------- a unit: all that hangs from some neighbouring pins ---------- */

  unit(ports: Net[]): { sheet: Sheet; ports: Map<string, number>; rowOf: Map<string, { x: number; y: number }> } {
    const outer = { ports: this.ports, rowOf: this.rowOf };
    this.ports = new Set(ports.map((p) => p.id));
    this.rowOf = new Map();
    const sheet = new Sheet();
    const rows = new Map<string, number>();
    const { els } = this.reach(ports);

    // The box with most of these nets on it, directly or through one chain.
    const link = (el: Element) => {
      const out: { term: Terminal; net: Net; port: Net; chain?: Chain }[] = [];
      const seen = new Set<string>();
      for (const s of this.signals(el)) {
        if (this.ports.has(s.net.id)) out.push({ ...s, port: s.net });
        else for (const t of this.waiting(s.net)) {
          if (t.el.kind !== "two") continue;
          const c = this.chain(t.el, t.term);
          if (c.end && this.ports.has(c.end.id) && !seen.has(c.els[0].el.id)) {
            for (const e of c.els) seen.add(e.el.id);
            out.push({ ...s, port: c.end, chain: c });
            break;
          }
        }
      }
      return out;
    };
    const boxes = [...els].filter((e) => e.kind === "box").map((el) => ({ el, links: link(el) })).filter((b) => b.links.length);
    boxes.sort((a, b) => b.links.length - a.links.length);
    if (boxes.length) this.boxUnit(sheet, boxes[0].el, boxes[0].links, ports, rows);

    for (const port of ports) {
      if (rows.has(port.id)) {
        this.grow(sheet, port, 3, rows.get(port.id)!, "R", true);
        continue;
      }
      const known = this.rowOf.get(port.id);
      if (this.grown.has(port.id) && known) {
        rows.set(port.id, this.gap(sheet, known.y, known.x, [...rows.values()]));
        continue;
      }
      if (!rows.size) {
        rows.set(port.id, 0);
        this.grow(sheet, port, 3, 0, "R");
        continue;
      }
      // Draw it apart, then slide it up under what is there.
      const sub = new Sheet();
      const before = new Map(this.rowOf);
      this.rowOf = new Map();
      this.grow(sub, port, 3, 0, "R");
      const y = Math.ceil(Math.max(sheet.bounds().y1 + 1 - Math.min(sub.bounds().y0, -1), ...[...rows.values()].map((r) => r + 2), this.tieRoom(port, rows)));
      sheet.merge(sub, 0, y);
      const inner = this.rowOf;
      this.rowOf = before;
      for (const [id, r] of inner) this.rowOf.set(id, { x: r.x, y: r.y + y });
      rows.set(port.id, y);
    }
    this.ties(sheet, ports, rows, 3);
    // Whatever is still left is joined to several of these nets at once.
    for (const el of els) if (!this.placed.has(el.id)) this.stray(sheet, el);

    const rowOf = this.rowOf;
    this.ports = outer.ports;
    this.rowOf = outer.rowOf;
    return { sheet, ports: rows, rowOf };
  }

  /** Chains between two of a unit's rows, which are drawn standing between them. */
  tiesOf(port: Net): Chain[] {
    return this.waiting(port).filter((t) => t.el.kind === "two").map((t) => this.chain(t.el, t.term)).filter((c) => c.end && this.ports.has(c.end.id));
  }

  /** How low a row must be for the parts between it and rows above to fit. */
  tieRoom(port: Net, rows: Map<string, number>): number {
    return Math.max(-INF, ...this.tiesOf(port).map((c) => (rows.has(c.end!.id) ? rows.get(c.end!.id)! + c.els.length * LEN : -INF)));
  }

  ties(sheet: Sheet, ports: Net[], rows: Map<string, number>, x = 4) {
    for (const port of ports) {
      for (const c of this.tiesOf(port)) {
        if (c.els.some((e) => this.placed.has(e.el.id))) continue;
        const a = rows.get(port.id), b = rows.get(c.end!.id);
        if (a === undefined || b === undefined) continue;
        this.fit(sheet, (dx) => this.run(c, x + dx, a, 0, b < a ? "U" : "D"), "x");
      }
    }
  }

  /** A free row for a line to leave by, as near as possible to where it is wanted. */
  gap(sheet: Sheet, y: number, x: number, taken: number[]): number {
    for (let d = 0; d < 400; d++) {
      const at = y + (d % 2 ? -(d + 1) / 2 : d / 2);
      if (taken.some((t) => Math.abs(t - at) < 2)) continue;
      if (sheet.free([], [{ x0: 0, x1: Math.min(x, 3), y0: at - 0.5, y1: at + 0.5 }])) return at;
    }
    return y;
  }

  stray(sheet: Sheet, el: Element) {
    const b = sheet.bounds();
    const x = 4, y = Math.ceil(b.y1) + 3;
    if (el.kind === "box") {
      this.placeBox(sheet, el, this.signals(el).map((s, i) => ({ term: s.term, at: this.headroom(el) + i * 2 })), x, y, "y");
      return;
    }
    this.fit(sheet, (_, dy) => [{ el, x, y: y + dy + (el.kind === "tri" ? TRI : 0), dir: "D", mirror: false, flip: false }], "y");
  }

  /** A box with its pins in line with the pins it is wired to, and room between rows for what hangs there. */
  boxUnit(sheet: Sheet, el: Element, links: { term: Terminal; net: Net; port: Net; chain?: Chain }[], ports: Net[], rows: Map<string, number>) {
    links.sort((a, b) => ports.indexOf(a.port) - ports.indexOf(b.port));
    // One row per net pair; a second pin on the same net still needs its own place on the box.
    const inLine = new Set(links.flatMap((l) => l.chain?.els.map((e) => e.el.id) ?? []));
    const need = links.map((l) => {
      let above = l.chain ? 2 : 1, below = l.chain ? 2 : 1;
      for (const n of new Set([l.net, l.port])) {
        for (const t of this.waiting(n)) {
          if (t.el.kind !== "two" || inLine.has(t.el.id)) continue;
          const c = this.chain(t.el, t.term);
          const h = c.els.length * LEN + 3;
          if (this.hangs(c) === "D") below = Math.max(below, h);
          else if (this.hangs(c) === "U") above = Math.max(above, h);
          else if (c.end && links.some((o) => o !== l && (o.port === c.end || o.net === c.end))) {
            if (links.findIndex((o) => o.port === c.end || o.net === c.end) > links.indexOf(l)) below = Math.max(below, h - 4);
          }
        }
      }
      return { above, below };
    });
    const at: number[] = [];
    links.forEach((l, i) => at.push(i ? at[i - 1] + need[i - 1].below + need[i].above : 0));
    links.forEach((l, i) => {
      if (!rows.has(l.port.id)) rows.set(l.port.id, at[i]);
      this.rowOf.set(l.port.id, { x: 0, y: rows.get(l.port.id)! });
      if (l.chain) this.rowOf.set(l.net.id, { x: 0, y: at[i] });
    });

    // What hangs from the rows stands between here and the box.
    for (const id of inLine) this.placed.add(id);
    this.placed.add(el.id);
    let x = 3;
    links.forEach((l, i) => {
      this.line(sheet, 0, 3, at[i]);
      if (this.waiting(l.port).some((t) => t.el.kind === "two")) x = Math.max(x, this.hang(sheet, l.port, 4, at[i], "D"));
    });
    this.ties(sheet, links.map((l) => l.port), rows);
    const edge = Math.max(x, ...sheet.solid.map((r) => Math.ceil(r.x1)));
    const cx = edge > 3 ? edge + 1 : 3;
    const len = Math.max(0, ...links.map((l) => l.chain?.els.length ?? 0));
    let shift = 0;
    links.forEach((l, i) => {
      if (!l.chain) return;
      const back: Chain = { els: [...l.chain.els].reverse().map((e) => ({ el: e.el, from: e.to, to: e.from })), end: l.net };
      for (const e of back.els) this.placed.delete(e.el.id);
      const { d } = this.fit(sheet, (dx) => this.run(back, cx + dx, at[i], back.els.length, "D"), "x");
      shift = Math.max(shift, d);
    });
    const cend = cx + shift + len * LEN + 1;
    let bx = cend + (len ? 2 : 0);
    links.forEach((l, i) => {
      if (l.chain && this.waiting(l.net).some((t) => t.el.kind === "two")) {
        this.hang(sheet, l.net, cend, at[i], "D");
        bx = Math.max(bx, ...sheet.solid.map((r) => Math.ceil(r.x1) + 2));
      }
    });
    const first = this.headroom(el);
    const box = this.placeBox(sheet, el, links.map((l, i) => ({ term: l.term, at: at[i] + first })), Math.max(bx, 7), -first, "x");
    links.forEach((l, i) => this.line(sheet, 0, box.x, at[i]));
    links.forEach((l, i) => {
      if (l.chain) this.grow(sheet, l.net, cend, at[i], "R", true);
    });
  }

  /* ---------- circuits with no box to hang from ---------- */

  /** Draw a set of connected parts, starting from wherever `variant` says. */
  free(els: Element[]): Sheet {
    const sheet = new Sheet();
    const starts = this.starts(els);
    starts[this.variant % starts.length](sheet);
    for (const el of els) if (!this.placed.has(el.id)) this.stray(sheet, el);
    return sheet;
  }

  starts(els: Element[]): ((sheet: Sheet) => void)[] {
    const boxes = els.filter((e) => e.kind === "box").sort((a, b) => b.terms.length - a.terms.length);
    if (boxes.length) return [(s) => void this.placeBox(s, boxes[0], [], 0, 0, "x")];
    const out: ((sheet: Sheet) => void)[] = [];
    const powered = (t: Terminal, kind: Net["kind"]) => this.net(t)?.kind === kind;
    const onSupply = els.some((e) => e.terms.some((t) => powered(t, "supply")));
    for (const el of els) {
      if (el.kind === "two") {
        for (const t of el.terms) {
          if (!powered(t, onSupply ? "supply" : "gnd") && !(els.length === 1 && t === el.terms[0])) continue;
          const c = this.chain(el, t);
          const dir: Side = powered(t, "gnd") ? "U" : "D";
          const end = c.end;
          if (!end || end.kind !== "signal") {
            out.unshift((s) => this.put(s, this.run(c, 0, 0, 0, dir)));
            continue;
          }
          // Down from the rail and then along, or all the way down.
          for (const across of c.els.length > 1 ? [true, false] : [true]) {
            out.push((s) => {
              const [head, ...rest] = c.els;
              const y = DY[dir] * LEN;
              if (!across) {
                this.put(s, this.run(c, 0, 0, 0, dir));
                this.grow(s, end, 0, y * c.els.length, c.els.length > 1 ? dir : "R");
                return;
              }
              this.put(s, this.run({ els: [head] }, 0, 0, 0, dir));
              const { d } = rest.length ? this.fit(s, (dx) => this.run({ els: rest }, dx, y, rest.length, "D"), "x") : { d: 0 };
              this.line(s, 0, d, y);
              this.grow(s, end, d + rest.length * LEN, y, "R");
            });
          }
        }
      } else if (el.kind === "tri" && el.terms.some((t) => powered(t, "supply") || powered(t, "gnd"))) {
        out.push((s) => {
          const flip = powered(el.terms[1], "gnd") || powered(el.terms[2], "supply");
          const [placed] = this.fit(s, () => [{ el, x: 0, y: 0, dir: "R", mirror: !isTransistor(el), flip }], "x").items;
          for (const pin of shapeOf(placed).pins) {
            const n = this.net(pin.term);
            if (n?.kind === "signal") this.grow(s, n, pin.x, pin.y, pin.side === "L" ? "R" : pin.side);
          }
        });
      }
    }
    if (!out.length) out.push((s) => {
      const el = els[0];
      this.fit(s, () => [{ el, x: 0, y: 0, dir: "D", mirror: false, flip: false }], "x");
      for (const pin of shapeOf(s.items[0]).pins) {
        const n = this.net(pin.term);
        if (n?.kind === "signal") this.grow(s, n, pin.x, pin.y, pin.side === "D" ? "D" : "R");
      }
    });
    return out;
  }
}

/* ---------- the whole drawing ---------- */

const isInput = (el: Element) => CATALOG[el.part.type].category === "Input" || el.type === "pot";
/** Drawn the usual way up and round: control on the left, ground end down. */
const isTransistor = (el: Element) => el.sym === "npn" || el.sym === "nmos";
const isOutput = (el: Element) => ["led", "motor", "npn", "nmos"].includes(el.type) || (el.kind !== "two" && CATALOG[el.part.type].category === "Output") || el.type === "buzzer";

/** Sets of parts joined by signals. Parts that share only power are separate circuits. */
function circuits(list: Netlist, layout: Layout): Element[][] {
  const left = new Set(list.elements.filter((e) => !layout.placed.has(e.id)));
  const out: Element[][] = [];
  for (const el of list.elements) {
    if (!left.has(el)) continue;
    const { els } = layout.reach(layout.signals(el).map((s) => s.net));
    els.add(el);
    const group = list.elements.filter((e) => els.has(e));
    for (const e of group) left.delete(e);
    out.push(group);
  }
  return out;
}

export interface Arrangement {
  items: Placed[];
  rails?: LayoutOptions["rails"];
}

/** Every arrangement worth trying for a circuit without a board; the caller keeps the tidiest. */
export function arrange(list: Netlist, judge: (items: Placed[]) => number): Arrangement {
  const { uno, battery, nets } = list;
  const supply = battery && nets.get(battery.terms[0].net), ground = battery && nets.get(battery.terms[1].net);
  const rails = !uno && supply?.kind === "supply" && ground?.kind === "gnd" ? { supply, ground } : undefined;
  let layout = new Layout(list, { rails });
  const sheet = new Sheet();

  if (uno) {
    layout.placed.add(uno.id);
    const sig = layout.signals(uno);
    const order = (n: Net) => sig.findIndex((s) => s.net === n);
    const all = layout.groups(sig.map((s) => s.net)).map((nets) => {
      const els = [...layout.reach(nets).els];
      return { nets, els, input: els.some(isInput) && !els.some(isOutput) };
    });
    // A pin wired only to another pin of the board has nothing to draw beside it.
    const units = all.filter((u) => u.els.length);
    const stray = all.filter((u) => !u.els.length);
    const chains = units.filter((u) => u.els.every((e) => e.kind === "two") && u.els.length > 1).length;
    layout.flat = chains >= 4;
    const drawn = units.map((u) => ({ ...u, ...layout.unit(u.nets) }));
    layout.flat = false;
    const height = (d: (typeof drawn)[number]) => d.sheet.bounds().y1 - d.sheet.bounds().y0;
    // Inputs on the left and outputs on the right, unless there is only one kind.
    let left = drawn.filter((d) => d.input), right = drawn.filter((d) => !d.input);
    if (!right.length) [left, right] = [[], left];
    const total = (ds: typeof drawn) => ds.reduce((s, d) => s + height(d) + 1, 0);
    // One long column is easy to read up to a point; after that, use both sides.
    const spill = (from: typeof drawn, to: typeof drawn, add: (d: (typeof drawn)[number]) => void) => {
      if (total(from) <= 75) return;
      while (from.length > 1 && total(from) - total(to) > height(from[from.length - 1]) + 1) add(from.pop()!);
    };
    if (!left.length) spill(right, left, (d) => left.unshift(d));
    else spill(left, right, (d) => right.push(d));

    const first = layout.headroom(uno);
    const side = (ds: typeof drawn, extra: typeof stray) => {
      const s = new Sheet();
      const rowOf = new Map<string, { x: number; y: number }>();
      for (const d of ds) layout.stack(s, d.sheet, d.ports, first, rowOf, d.rowOf);
      const nets = [...ds.flatMap((d) => d.nets), ...extra.flatMap((u) => u.nets)];
      let low = Math.max(first - 2, ...[...rowOf.values()].map((r) => r.y));
      const pins = sig.filter((p) => nets.includes(p.net)).sort((a, b) => order(a.net) - order(b.net)).map((p) => ({ term: p.term, at: rowOf.get(p.net.id)?.y ?? (low += 2) }));
      // Two pins on one net cannot share a row.
      pins.forEach((p, i) => { while (pins.findIndex((q) => q.at === p.at) < i) p.at = low += 2; });
      return { s, pins };
    };
    const l = side(left, []), r = side(right, stray);
    const box = layout.boxOf(uno, l.pins, r.pins)!;
    layout.put(sheet, [{ el: uno, x: 0, y: 0, dir: "R", mirror: false, flip: false, box }]);
    sheet.merge(r.s, box.w + 1, 0);
    sheet.merge(l.s, -1, 0, true);
  }

  // Everything else stands side by side: between the rails, or under the board's part of the drawing.
  const groups = circuits(list, layout);
  const loose = groups.filter((g) => g.every((e) => !e.terms.some((t) => t.used)));
  const live = groups.filter((g) => !loose.includes(g));
  live.sort((a, b) => Number(b.includes(battery!)) - Number(a.includes(battery!)));
  const blocks = live.map((els) => {
    const count = layout.fork(0).starts(els).length;
    let best: { sheet: Sheet; layout: Layout; cost: number } | null = null;
    for (let v = 0; v < Math.min(count, 14); v++) {
      const f = layout.fork(v);
      const s = f.free(els);
      const cost = count === 1 ? 0 : judge(s.items);
      if (!best || cost < best.cost) best = { sheet: s, layout: f, cost };
    }
    layout = best!.layout;
    return best!.sheet;
  });
  const row = (list: Sheet[], y: number, x: number, limit: number, middle: boolean) => {
    const tall = Math.max(0, ...list.map((b) => b.bounds().y1 - b.bounds().y0));
    let cx = x, top = y, low = y;
    for (const b of list) {
      const r = b.bounds();
      if (cx > x && cx + r.x1 - r.x0 > limit) {
        cx = x;
        top = low + 3;
      }
      const lift = middle ? Math.floor((tall - (r.y1 - r.y0)) / 2) : 0;
      sheet.merge(b, Math.ceil(cx - r.x0), Math.ceil(top + lift - r.y0));
      low = Math.max(low, top + r.y1 - r.y0);
      cx = Math.ceil(cx + r.x1 - r.x0) + 3;
    }
  };
  if (rails) row(blocks, 0, 0, INF, true);
  else if (blocks.length) {
    const b = sheet.bounds();
    row(blocks, sheet.items.length ? b.y1 + 3 : 0, b.x0, Math.max(b.x1, b.x0 + 60), false);
  }
  if (loose.length) {
    const b = sheet.bounds();
    const singles = loose.flat().map((el) => {
      const s = new Sheet();
      if (el.kind === "box") layout.put(s, [{ el, x: 0, y: 0, dir: "R", mirror: false, flip: false, box: layout.boxOf(el, [], [])! }]);
      else layout.put(s, [{ el, x: 0, y: 0, dir: "D", mirror: false, flip: false }]);
      return s;
    });
    row(singles, sheet.items.length ? b.y1 + (rails ? 7 : 3) : 0, b.x0, Math.max(b.x1, b.x0 + 60), false);
  }
  return { items: sheet.items, rails };
}
