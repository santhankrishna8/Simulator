import type { Element, Terminal } from "./netlist";

/**
 * Where a symbol's connections, body and lettering are. Everything is in drawing units of 10 px,
 * and every connection sits on a whole unit so that wires can run on a grid.
 */

export type Side = "L" | "R" | "U" | "D";

export interface Rect { x0: number; y0: number; x1: number; y1: number }

export interface BoxPin { term: Terminal; side: Side; at: number }

export interface Placed {
  el: Element;
  /** Position of the first connection, or a box's top-left corner. */
  x: number;
  y: number;
  /** Two-ended parts: the way from the first connection to the second. */
  dir: Side;
  /** Seen in a mirror, left for right. */
  mirror: boolean;
  /** Three-ended parts and relay contacts: upside down. */
  flip: boolean;
  /** Relay: the coil's ends swapped. */
  swap?: boolean;
  box?: { w: number; h: number; pins: BoxPin[] };
}

export interface PinAt { term: Terminal; x: number; y: number; side: Side }

export interface Label { text: string; x: number; y: number; anchor: "start" | "middle" | "end"; size: number; bold?: boolean; quiet?: boolean; rect: Rect }

export interface Shape { pins: PinAt[]; body: Rect; labels: Label[] }

export const DX: Record<Side, number> = { L: -1, R: 1, U: 0, D: 0 };
export const DY: Record<Side, number> = { L: 0, R: 0, U: -1, D: 1 };
export const OPPOSITE: Record<Side, Side> = { L: "R", R: "L", U: "D", D: "U" };

/** Length of a two-ended symbol, connection to connection. */
export const LEN = 6;
/** How far a three-ended symbol's ends are from its side connection. */
export const TRI = 4;

/** Width of a line of lettering, on the generous side as fonts differ. */
export const textWidth = (text: string, size: number) => (text.length * size * 0.6) / 10;

export function label(text: string, x: number, y: number, anchor: Label["anchor"], size = 12, extra: Partial<Label> = {}): Label {
  const w = textWidth(text, size);
  const x0 = anchor === "start" ? x : anchor === "end" ? x - w : x - w / 2;
  return { text, x, y, anchor, size, ...extra, rect: { x0, x1: x0 + w, y0: y - size * 0.085, y1: y + size * 0.03 } };
}

const mirrorSide = (s: Side): Side => (s === "L" ? "R" : s === "R" ? "L" : s);

export function shapeOf(p: Placed): Shape {
  const { el, x, y } = p;
  if (p.box) {
    const { w, h, pins } = p.box;
    const s = 11;
    const labels: Label[] = [];
    const at = pins.map((b): PinAt => {
      const side = p.mirror ? mirrorSide(b.side) : b.side;
      const t = b.term.label;
      if (side === "L" || side === "R") {
        labels.push(label(t, side === "L" ? x + 0.6 : x + w - 0.6, y + b.at + 0.4, side === "L" ? "start" : "end", s, { quiet: true }));
        return { term: b.term, x: side === "L" ? x - 1 : x + w + 1, y: y + b.at, side };
      }
      const px = p.mirror ? x + w - b.at : x + b.at;
      labels.push(label(t, px, side === "U" ? y + 1.3 : y + h - 0.6, "middle", s, { quiet: true }));
      return { term: b.term, x: px, y: side === "U" ? y - 1 : y + h + 1, side };
    });
    const inner = (side: Side) => Math.max(0, ...pins.filter((b) => (p.mirror ? mirrorSide(b.side) : b.side) === side).map((b) => textWidth(b.term.label, s) + 0.6));
    const cx = x + (inner("L") + w - inner("R")) / 2;
    const lines = boxTitle(el);
    // Centred in the space the supply and ground names leave.
    const has = (side: Side) => (pins.some((b) => b.side === side) ? 1.4 : 0);
    const top = y + (h + has("U") - has("D")) / 2 - (lines.length * 1.5) / 2 + 1.1;
    lines.forEach((t, i) => labels.push(label(t, cx, top + i * 1.5, "middle", 13, { bold: true })));
    return { pins: at, body: { x0: x, y0: y, x1: x + w, y1: y + h }, labels };
  }
  if (el.kind === "two") {
    const [a, b] = el.terms;
    const pins: PinAt[] = [
      { term: a, x, y, side: OPPOSITE[p.dir] },
      { term: b, x: x + DX[p.dir] * LEN, y: y + DY[p.dir] * LEN, side: p.dir },
    ];
    const half = el.sym === "resistor" || el.sym === "buzzer" ? 0.8 : el.sym === "switch" || el.sym === "button" ? 1.2 : el.sym === "led" || el.sym === "ldr" ? 1.4 : 1.8;
    const extra = el.sym === "led" || el.sym === "ldr" ? 2.6 : el.sym === "buzzer" ? 2.4 : el.sym === "button" ? 1.6 : half;
    if (p.dir === "L" || p.dir === "R") {
      const x0 = Math.min(pins[0].x, pins[1].x);
      const body = { x0: x0 + 1, x1: x0 + LEN - 1, y0: y - extra, y1: y + half };
      // Arrows of light take the space above, so the lettering goes below.
      const below = extra > 2;
      return { pins, body, labels: [label(`${el.ref}  ${el.value}`.trim(), x0 + LEN / 2, below ? y + half + 1.3 : y - half - 0.5, "middle")] };
    }
    const y0 = Math.min(pins[0].y, pins[1].y);
    const m = p.mirror ? -1 : 1;
    const xs = [x - half * m, x + extra * m].sort((q, r) => q - r);
    const lx = x + (extra + 0.5) * m;
    const anchor = p.mirror ? "end" : "start";
    const lines = [el.ref, el.value].filter(Boolean);
    return {
      pins, body: { x0: xs[0], x1: xs[1], y0: y0 + 1, y1: y0 + LEN - 1 },
      labels: lines.map((t, i) => label(t, lx, y0 + (lines.length === 1 ? 3.4 : 2.7 + i * 1.4), anchor, 12, { bold: i === 0 && !!el.ref })),
    };
  }
  const m = p.mirror ? -1 : 1, v = p.flip ? -1 : 1;
  if (el.kind === "tri") {
    const [side, up, down] = el.terms;
    const pins: PinAt[] = [
      { term: side, x, y, side: p.mirror ? "R" : "L" },
      { term: up, x: x + TRI * m, y: y - TRI * v, side: p.flip ? "D" : "U" },
      { term: down, x: x + TRI * m, y: y + TRI * v, side: p.flip ? "U" : "D" },
    ];
    const xs = [x + 1 * m, x + 5.4 * m].sort((q, r) => q - r);
    return {
      pins, body: { x0: xs[0], x1: xs[1], y0: y - 3, y1: y + 3 },
      labels: [el.ref, el.value].map((t, i) => label(t, x + 6 * m, y - 0.3 + i * 1.4, p.mirror ? "end" : "start", 12, { bold: i === 0 })),
    };
  }
  // Relay: the coil on the left, its contacts on the right.
  const [ca, cb, com, nc, no] = el.terms;
  const yy = (n: number) => (p.flip ? LEN - n : n);
  const pins: PinAt[] = [
    { term: p.swap ? cb : ca, x, y, side: "U" },
    { term: p.swap ? ca : cb, x, y: y + LEN, side: "D" },
    { term: com, x: x + 7 * m, y: y + yy(0), side: p.flip ? "D" : "U" },
    { term: nc, x: x + 5 * m, y: y + yy(6), side: p.flip ? "U" : "D" },
    { term: no, x: x + 9 * m, y: y + yy(6), side: p.flip ? "U" : "D" },
  ];
  const xs = [x - 2 * m, x + 10 * m].sort((q, r) => q - r);
  return {
    pins, body: { x0: xs[0], x1: xs[1], y0: y + 1, y1: y + LEN - 1 },
    labels: [el.ref, el.value].map((t, i) => label(t, x + 10.5 * m, y + 2.7 + i * 1.4, p.mirror ? "end" : "start", 12, { bold: i === 0 })),
  };
}

/** A box's name, on two lines if it is long. */
export function boxTitle(el: Element): string[] {
  const name = [el.value, el.ref].filter(Boolean).join(" ");
  if (name.length <= 9 || !name.includes(" ")) return [name];
  const words = name.split(" ");
  let best = 1, width = Infinity;
  for (let i = 1; i < words.length; i++) {
    const w = Math.max(words.slice(0, i).join(" ").length, words.slice(i).join(" ").length);
    if (w < width) { width = w; best = i; }
  }
  return [words.slice(0, best).join(" "), words.slice(best).join(" ")];
}

/** Room a power symbol or name tag takes up, drawn from a connection that faces `side`. */
export function flagRect(kind: "gnd" | "supply" | "tag", x: number, y: number, side: Side, name: string): Rect {
  const w = textWidth(name, 12);
  if (kind === "gnd" && side !== "U") {
    const fx = x + DX[side] * 1;
    return { x0: Math.min(x, fx - 1.2), x1: Math.max(x, fx + 1.2), y0: y, y1: y + 2.4 };
  }
  if (kind === "supply" && side !== "D") {
    const fx = x + DX[side] * 1;
    return { x0: Math.min(x, fx - Math.max(1, w / 2)), x1: Math.max(x, fx + Math.max(1, w / 2)), y0: y - 3, y1: y };
  }
  if (side === "L" || side === "R") {
    const far = x + DX[side] * (w + 2.2);
    return { x0: Math.min(x, far), x1: Math.max(x, far), y0: y - 0.9, y1: y + 0.9 };
  }
  return { x0: x - w / 2 - 0.5, x1: x + w / 2 + 0.5, y0: side === "U" ? y - 2.8 : y, y1: side === "U" ? y : y + 2.8 };
}

export const overlaps = (a: Rect, b: Rect) => a.x0 < b.x1 - 0.01 && b.x0 < a.x1 - 0.01 && a.y0 < b.y1 - 0.01 && b.y0 < a.y1 - 0.01;
