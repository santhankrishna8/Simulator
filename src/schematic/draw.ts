import { LED_COLORS } from "@/sim/catalog";
import type { Diagram, Flag } from "./diagram";
import { DX, DY, shapeOf, type Placed } from "./symbols";
import { tagRect } from "./route";

/**
 * The diagram as plain SVG shapes. The dialog, the build guide and the downloaded file all use
 * this one list, so they look the same. Units here are pixels: ten to a grid step.
 */

export type Prim =
  | { t: "path"; d: string; fill?: string; width?: number; dash?: string; transform?: string }
  | { t: "circle"; x: number; y: number; r: number; fill?: string; width?: number }
  | { t: "text"; x: number; y: number; text: string; size: number; anchor: "start" | "middle" | "end"; bold?: boolean; color?: string };

/** Shapes that light up and are clicked together. */
export interface Group { key: string; part?: string; net?: string; title: string; prims: Prim[] }

export const INK = "#1f3038";
const QUIET = "#4c5f69";
const PAPER = "#ffffff";
export const FONT = "'Helvetica Neue', Helvetica, Arial, sans-serif";

const n = (v: number) => String(Math.round(v * 100) / 100);

/** Turns a symbol drawn along +x into the way it runs. Arrows of light always end up on top or on the right. */
function turn(p: Placed): string {
  const [a, b, c, d] = p.dir === "R" ? [1, 0, 0, 1] : p.dir === "L" ? [-1, 0, 0, 1] : p.dir === "D" ? [0, 1, p.mirror ? 1 : -1, 0] : [0, -1, p.mirror ? 1 : -1, 0];
  return `matrix(${a} ${b} ${c} ${d} ${n(p.x * 10)} ${n(p.y * 10)})`;
}

const ZIGZAG = "l2 -7 l4 14 l4 -14 l4 14 l4 -14 l4 14 l2 -7";
/** Two little arrows, leaving the symbol or falling on it. */
const LIGHT_OUT = "M32 -13 l7 -10 M39 -23 l-1.2 4.6 M39 -23 l-4.2 2.2 M40 -11 l7 -10 M47 -21 l-1.2 4.6 M47 -21 l-4.2 2.2";
const LIGHT_IN = "M23 -23 l5 11 M28 -12 l-4.2 -2.4 M28 -12 l1 -4.7 M33 -23 l5 11 M38 -12 l-4.2 -2.4 M38 -12 l1 -4.7";

function twoEnded(p: Placed): Prim[] {
  const tf = turn(p);
  const path = (d: string, fill?: string, width = 1.7): Prim => ({ t: "path", d, fill, width, transform: tf });
  const mid = { x: 0, y: 0 };
  mid.x = p.x * 10 + DX[p.dir] * 30;
  mid.y = p.y * 10 + DY[p.dir] * 30;
  const letter = (text: string): Prim => ({ t: "text", x: mid.x, y: mid.y + 5.4, text, size: 15, anchor: "middle", bold: true });
  switch (p.el.sym) {
    case "resistor":
      return [path(`M0 0 H18 ${ZIGZAG} H60`)];
    case "ldr":
      return [path(`M0 0 H18 ${ZIGZAG} H60`), path(LIGHT_IN, undefined, 1.3)];
    case "diode":
      return [path("M0 0 H60"), path("M21 -9 L39 0 L21 9 Z", INK), path("M39 -9 V9", undefined, 2.2)];
    case "zener":
      return [path("M0 0 H60"), path("M21 -9 L39 0 L21 9 Z", INK), path("M35 -12 L39 -9 V9 L43 12", undefined, 2.2)];
    case "inductor":
      return [path("M0 0 H12 a4.5 5.5 0 0 1 9 0 a4.5 5.5 0 0 1 9 0 a4.5 5.5 0 0 1 9 0 a4.5 5.5 0 0 1 9 0 H60")];
    case "led": {
      const tint = LED_COLORS[String(p.el.part.props.color)]?.lit ?? PAPER;
      return [path("M0 0 H60"), path("M21 -9 L39 0 L21 9 Z", tint), path("M39 -9 V9", undefined, 2.2), path(LIGHT_OUT, undefined, 1.3)];
    }
    case "capacitor":
      // The curved plate and the plus sign mark an electrolytic.
      return [path("M0 0 H27 M34 0 H60"), path("M27 -13 V13", undefined, 2.4), path("M38 -13 Q30.5 0 38 13", undefined, 2.4), path("M18 -13 h7 M21.5 -16.5 v7", undefined, 1.3)];
    case "battery":
      return [path("M0 0 H21 M39 0 H60"), path("M21 -14 V14 M33 -14 V14", undefined, 1.8), path("M27 -7 V7 M39 -7 V7", undefined, 3.4), path("M10 -13 h7 M13.5 -16.5 v7", undefined, 1.3)];
    case "button":
      return [path("M0 0 H18 M42 0 H60"), path("M16 -7 H44 M30 -7 V-14 M24 -14 H36"), dot(p, 20, 0), dot(p, 40, 0)];
    case "switch": {
      const closed = switchClosed(p);
      return [path("M0 0 H18 M42 0 H60"), path(closed ? "M21.5 -1.8 L39 -2.6" : "M21.5 -1.8 L40 -11"), dot(p, 20, 0), dot(p, 40, 0)];
    }
    case "buzzer":
      return [path("M0 0 H22 V-7 M60 0 H38 V-7"), path("M16 -7 H44 A14 15 0 0 0 16 -7 Z", PAPER), path("M6 -8 h7 M9.5 -11.5 v7", undefined, 1.3)];
    case "motor":
      return [path("M0 0 H14 M46 0 H60"), { t: "circle", ...mid, r: 16, fill: PAPER, width: 1.7 }, letter("M")];
    case "meter":
      return [path("M0 0 H14 M46 0 H60"), { t: "circle", ...mid, r: 16, fill: PAPER, width: 1.7 }, letter(p.el.part.props.mode === "A" ? "A" : "V")];
  }
  return [path("M0 0 H12 M48 0 H60"), path("M12 -12 H48 V12 H12 Z", PAPER)];
}

/** Whether a switch joins the two ends that are drawn. */
function switchClosed(p: Placed): boolean {
  return p.el.terms.some((t) => t.id === (Number(p.el.part.props.pos) ? "p2" : "p1"));
}

function dot(p: Placed, along: number, across: number): Prim {
  const x = p.x * 10 + DX[p.dir] * along + Math.abs(DY[p.dir]) * across, y = p.y * 10 + DY[p.dir] * along + Math.abs(DX[p.dir]) * across;
  return { t: "circle", x, y, r: 2.2, fill: PAPER, width: 1.5 };
}

function threeEnded(p: Placed): Prim[] {
  const tf = `matrix(${p.mirror ? -1 : 1} 0 0 ${p.flip ? -1 : 1} ${n(p.x * 10)} ${n(p.y * 10)})`;
  const path = (d: string, fill?: string, width = 1.7): Prim => ({ t: "path", d, fill, width, transform: tf });
  switch (p.el.sym) {
    case "npn":
      return [
        { t: "circle", x: p.x * 10 + (p.mirror ? -32 : 32), y: p.y * 10, r: 21, fill: PAPER, width: 1.4 },
        path("M0 0 H24"), path("M24 -12 V12", undefined, 3), path("M24 -5 L40 -16 V-40 M24 5 L40 16 V40"), path("M38.6 15 L31.4 14 L34.8 8.6 Z", INK, 1),
      ];
    case "nmos":
      return [
        { t: "circle", x: p.x * 10 + (p.mirror ? -32 : 32), y: p.y * 10, r: 21, fill: PAPER, width: 1.4 },
        path("M0 0 H20 M20 -12 V12", undefined, 2), path("M25 -15 V-7 M25 -4 V4 M25 7 V15", undefined, 2.6),
        path("M25 -11 H40 V-40 M25 0 H40 M25 11 H40 V40 M40 0 V11"), path("M26 0 L33 -4 V4 Z", INK, 1),
      ];
    case "pot":
      return [path(`M40 -40 V-14 ${ZIGZAG.replace(/l(-?\d+) (-?\d+)/g, (_, a, b) => `l${b} ${Number(a) * 1.17}`)} V40`), path("M0 0 H30"), path("M31 0 L22 -4.5 V4.5 Z", INK, 1)];
  }
  // Two-way switch: the lever points at whichever side is joined.
  const lever = Number(p.el.part.props.pos) ? 1 : -1;
  const c = (x: number, y: number): Prim => ({ t: "circle", x: p.x * 10 + (p.mirror ? -x : x), y: p.y * 10 + (p.flip ? -y : y), r: 2.2, fill: PAPER, width: 1.5 });
  return [path("M0 0 H14 M40 -40 V-14 M40 40 V14"), path(`M18 ${lever} L38 ${lever * 12}`), c(16, 0), c(40, -12), c(40, 12)];
}

function relay(p: Placed): Prim[] {
  const m = p.mirror ? -1 : 1;
  const tf = `matrix(${m} 0 0 1 ${n(p.x * 10)} ${n(p.y * 10)})`;
  const path = (d: string, fill?: string, width = 1.7, dash?: string): Prim => ({ t: "path", d, fill, width, dash, transform: tf });
  const y = (v: number) => (p.flip ? 60 - v : v);
  const pin = (id: string) => p.el.terms.find((t) => t.id === id)!.used;
  const c = (x: number, v: number): Prim => ({ t: "circle", x: p.x * 10 + m * x, y: p.y * 10 + y(v), r: 2.2, fill: PAPER, width: 1.5 });
  const small = (text: string, x: number, v: number): Prim => ({ t: "text", x: p.x * 10 + m * x, y: p.y * 10 + y(v) + 3, text, size: 8, anchor: "middle", color: QUIET });
  return [
    path("M0 0 V18 M0 42 V60"), path("M-15 18 H15 V42 H-15 Z M-15 42 L15 18", PAPER),
    path("M15 30 H58", undefined, 1.2, "4 3"),
    path(`M70 ${y(pin("com") ? 0 : 10)} V${y(16)} M50 ${y(pin("nc") ? 60 : 50)} V${y(44)} M90 ${y(pin("no") ? 60 : 50)} V${y(44)}`),
    path(`M69 ${y(20)} L52 ${y(41)}`), c(70, 18), c(50, 42), c(90, 42), small("NC", 61, 47), small("NO", 79, 47),
  ];
}

function flagPrims(f: Flag): Prim[] {
  const x = f.x * 10, y = f.y * 10;
  const fx = x + DX[f.side] * 10;
  if (f.kind === "gnd") return [{ t: "path", d: `M${n(x)} ${n(y)} H${n(fx)} V${n(y + 12)}`, width: 1.7 }, { t: "path", d: `M${n(fx - 10)} ${n(y + 12)} h20 M${n(fx - 6.5)} ${n(y + 16.5)} h13 M${n(fx - 3)} ${n(y + 21)} h6`, width: 1.9 }];
  return [
    { t: "path", d: `M${n(x)} ${n(y)} H${n(fx)} V${n(y - 12)}`, width: 1.7 }, { t: "path", d: `M${n(fx - 5)} ${n(y - 10)} L${n(fx)} ${n(y - 16)} L${n(fx + 5)} ${n(y - 10)}`, width: 1.7 },
    { t: "text", x: fx, y: y - 20, text: f.name, size: 12, anchor: "middle", bold: true },
  ];
}

export function drawDiagram(dia: Diagram): Group[] {
  const groups: Group[] = [];
  for (const p of dia.items) {
    const shape = shapeOf(p);
    const prims: Prim[] = [];
    if (p.box) {
      const b = shape.body;
      for (const pin of shape.pins) prims.push({ t: "path", d: `M${n(pin.x * 10)} ${n(pin.y * 10)} l${-DX[pin.side] * 10} ${-DY[pin.side] * 10}`, width: 1.7 });
      prims.push({ t: "path", d: `M${n(b.x0 * 10)} ${n(b.y0 * 10)} H${n(b.x1 * 10)} V${n(b.y1 * 10)} H${n(b.x0 * 10)} Z`, fill: "#f4f8f9", width: 1.9 });
    } else prims.push(...(p.el.kind === "two" ? twoEnded(p) : p.el.kind === "tri" ? threeEnded(p) : relay(p)));
    for (const l of shape.labels) if (l.text) prims.push({ t: "text", x: l.x * 10, y: l.y * 10, text: l.text, size: l.size, anchor: l.anchor, bold: l.bold, color: l.quiet ? QUIET : undefined });
    groups.push({ key: `part:${p.el.id}`, part: p.el.id, title: [p.el.ref, p.el.value].filter(Boolean).join(" "), prims });
  }
  for (const net of dia.nets) {
    const prims: Prim[] = [];
    for (const w of dia.wires) if (w.net === net.id) prims.push({ t: "path", d: `M${n(w.seg.x0 * 10)} ${n(w.seg.y0 * 10)} L${n(w.seg.x1 * 10)} ${n(w.seg.y1 * 10)}`, width: 1.7 });
    for (const f of dia.flags) if (f.net === net.id) prims.push(...flagPrims(f));
    for (const t of dia.tags) if (t.net === net.id) {
      const r = tagRect(t, t.name);
      prims.push({ t: "path", d: `M${n(t.x * 10)} ${n(t.y * 10)} l${DX[t.side] * 10} ${DY[t.side] * 10}`, width: 1.7 });
      prims.push({ t: "path", d: `M${n(r.x0 * 10)} ${n(r.y0 * 10)} H${n(r.x1 * 10)} V${n(r.y1 * 10)} H${n(r.x0 * 10)} Z`, fill: "#fff7dc", width: 1.2 });
      prims.push({ t: "text", x: (r.x0 + r.x1) * 5, y: (r.y0 + r.y1) * 5 + 4, text: t.name, size: 11, anchor: "middle" });
    }
    for (const d of dia.dots) if (d.net === net.id) prims.push({ t: "circle", x: d.x * 10, y: d.y * 10, r: 3.2, fill: INK, width: 0 });
    if (prims.length) groups.push({ key: `net:${net.id}`, net: net.id, title: net.name, prims });
  }
  return groups;
}

export interface View { x: number; y: number; w: number; h: number }

export function viewOf(dia: Diagram, pad = 1.6): View {
  const b = dia.bounds;
  // A very small circuit is not blown up to fill the page.
  const w = Math.max(b.x1 - b.x0 + pad * 2, 30), h = Math.max(b.y1 - b.y0 + pad * 2, 16);
  return { x: ((b.x0 + b.x1 - w) / 2) * 10, y: ((b.y0 + b.y1 - h) / 2) * 10, w: w * 10, h: h * 10 };
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function primSvg(p: Prim): string {
  if (p.t === "text") return `<text x="${n(p.x)}" y="${n(p.y)}" font-size="${p.size}" text-anchor="${p.anchor}"${p.bold ? ' font-weight="600"' : ""} fill="${p.color ?? INK}">${esc(p.text)}</text>`;
  const paint = `fill="${p.fill ?? "none"}"${p.width === 0 ? "" : ` stroke="${INK}" stroke-width="${p.width ?? 1.7}"`}`;
  if (p.t === "circle") return `<circle cx="${n(p.x)}" cy="${n(p.y)}" r="${p.r}" ${paint}/>`;
  return `<path d="${p.d}" ${paint}${p.dash ? ` stroke-dasharray="${p.dash}"` : ""}${p.transform ? ` transform="${p.transform}"` : ""}/>`;
}

/** A complete file that opens on its own in any program that reads SVG. */
export function diagramSvg(dia: Diagram, title: string): string {
  const v = viewOf(dia);
  const body = drawDiagram(dia).map((g) => `<g><title>${esc(g.title)}</title>${g.prims.map(primSvg).join("")}</g>`).join("\n");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${n(v.x)} ${n(v.y)} ${n(v.w)} ${n(v.h)}" width="${n(v.w)}" height="${n(v.h)}" font-family="${FONT}" stroke-linecap="round" stroke-linejoin="round">
<title>${esc(title)}</title>
<rect x="${n(v.x)}" y="${n(v.y)}" width="${n(v.w)}" height="${n(v.h)}" fill="${PAPER}"/>
${body}
</svg>
`;
}
