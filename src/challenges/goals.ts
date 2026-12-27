import { CATALOG } from "@/sim/catalog";
import type { Doc, Part } from "@/sim/model";
import type { Ctx, Frame, Goal } from "@/lessons/types";

/** How much of what happened is kept to judge a challenge: about 24 seconds at 60 frames a second. */
export const TRACE_FRAMES = 1500;

/* ---------- what happened to this bench ---------- */

/** Knobs, sliders and switch levers: moving one is using the circuit, not changing it. */
const isControl = (p: Part, key: string) => (p.type === "switch" && key === "pos") || !!CATALOG[p.type].props.find((d) => d.key === key)?.live;

function sameCircuit(a: Doc, b: Doc): boolean {
  if (a === b) return true;
  if (a.wires !== b.wires || a.parts.length !== b.parts.length) return false;
  return a.parts.every((p, i) => {
    const q = b.parts[i];
    if (p === q) return true;
    return p.id === q.id && p.x === q.x && p.y === q.y && p.rot === q.rot && Object.keys(q.props).every((k) => p.props[k] === q.props[k] || isControl(q, k));
  });
}

/**
 * The frames since the simulation was last started or the circuit last changed, so that what an
 * earlier attempt did never counts for this one.
 */
export function history(c: Ctx): Frame[] {
  const all = c.trace;
  let from = all.length;
  while (from > 0) {
    const f = all[from - 1], next = all[from];
    if (next ? f.t >= next.t || !f.doc || !sameCircuit(f.doc, next.doc!) : !f.doc) break;
    from--;
  }
  return all.slice(from);
}

const goal = (label: string, test: (frames: Frame[], c: Ctx) => boolean): Goal => ({
  label,
  test: (c) => {
    const frames = history(c);
    return frames.length > 0 && test(frames, c);
  },
});
export { goal as during };

/** Nothing went over its limit since the start, not even briefly. The first moments do not count: a chip is still waking up. */
export const calm: Goal = goal("Nothing goes over its limits", (fs) => fs[fs.length - 1].t - fs[0].t > 0.5 && !fs.some((f) => f.alarm && f.t - fs[0].t > 0.1));

/* ---------- lights ---------- */

const ledIds = (doc: Doc, color?: string) => doc.parts.filter((p) => p.type === "led" && (!color || p.props.color === color)).map((p) => p.id);
export const leds = ledIds;
export const glowing = (f: Frame, id: string, min = 0.15) => (f.parts[id]?.glow ?? 0) >= min && !f.parts[id]?.burned;
export const anyGlow = (f: Frame, min = 0.15) => ledIds(f.doc!).some((id) => glowing(f, id, min));
export const amps = (f: Frame, id: string) => Math.abs(f.parts[id]?.i ?? 0);

/* ---------- time ---------- */

export interface Spell<T> {
  state: T;
  from: number;
  to: number;
  /** Seen from its beginning to its end. */
  whole: boolean;
}

/** The frames as a list of spells in which `read` stayed the same. Spells shorter than `min` seconds are glossed over. */
export function spells<T>(frames: Frame[], read: (f: Frame) => T, min = 0): Spell<T>[] {
  const raw: Spell<T>[] = [];
  for (const f of frames) {
    const state = read(f);
    const last = raw[raw.length - 1];
    if (last) last.to = f.t;
    if (!last || last.state !== state) raw.push({ state, from: f.t, to: f.t, whole: raw.length > 0 });
  }
  if (raw.length) raw[raw.length - 1].whole = false;
  const out: Spell<T>[] = [];
  for (const s of raw) {
    if (s.whole && s.to - s.from < min) continue;
    const last = out[out.length - 1];
    if (last && last.state === s.state) Object.assign(last, { to: s.to, whole: last.whole && s.whole });
    else out.push({ ...s });
  }
  return out;
}

/** Seconds from one flash to the next over the last few seconds, or null if it is not flashing evenly. */
export function flashPeriod(frames: Frame[], id: string, seconds = 4): number | null {
  const end = frames[frames.length - 1].t;
  const ons = spells(frames.filter((f) => f.t > end - seconds), (f) => glowing(f, id)).filter((s) => s.state && s.whole);
  if (ons.length < 3) return null;
  const gaps = ons.slice(1).map((s, i) => s.from - ons[i].from);
  const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  if (end - ons[ons.length - 1].from > mean * 2.2) return null; // it has stopped
  return gaps.every((g) => Math.abs(g - mean) < Math.max(0.05, mean * 0.25)) ? mean : null;
}

/* ---------- pressing the button ---------- */

export interface Press {
  /** The last frame before the press, and the first of it. */
  before: Frame;
  down: Frame;
  /** From letting go until the next press, or until now. */
  after: Frame[];
  /** While held. */
  held: Frame[];
}

/** Every press that has been let go again. */
export function presses(frames: Frame[]): Press[] {
  const out: Press[] = [];
  for (let i = 1; i < frames.length; i++) {
    if (!frames[i].pressed || frames[i - 1].pressed) continue;
    let up = i;
    while (up < frames.length && frames[up].pressed) up++;
    if (up === frames.length) break;
    let end = up;
    while (end < frames.length && !frames[end].pressed) end++;
    out.push({ before: frames[i - 1], down: frames[i], held: frames.slice(i, up), after: frames.slice(up, end) });
    i = end - 1;
  }
  return out;
}

/* ---------- moving a control ---------- */

const controlAt = (f: Frame, type: Part["type"], key: string) => {
  const p = f.doc!.parts.find((x) => x.type === type);
  return p ? Number(p.props[key]) : NaN;
};

/** The frames in which a control was in a range and had been left alone for `settle` seconds. */
export function whileAt(frames: Frame[], type: Part["type"], key: string, ok: (v: number) => boolean, settle = 0.6): Frame[] {
  let since = frames[0]?.t ?? 0, last = NaN;
  return frames.filter((f) => {
    const v = controlAt(f, type, key);
    if (v !== last) {
      last = v;
      since = f.t;
    }
    return ok(v) && f.t - since >= settle;
  });
}
