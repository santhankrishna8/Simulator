import type { Frame, FramePart } from "./types";

/** About one frame at full speed. */
const SPAN = 0.015;
const MAX = 360;

/** A frame being put together from several short ones; `from` is when it began. */
type Open = Frame & { from?: number };

/** An LED looks as bright as its mean current to the power 0.6 (see the engine), so mean that, not the glow. */
const GAMMA = 0.6;

/** The mean of two stretches of time, by how long each lasted. */
function blend(a: FramePart, b: FramePart, share: number): FramePart {
  const mix = (x: number, y: number) => x * (1 - share) + y * share;
  return { ...b, i: mix(a.i, b.i), v: mix(a.v, b.v), ...(a.glow !== undefined && b.glow !== undefined ? { glow: mix(a.glow ** (1 / GAMMA), b.glow ** (1 / GAMMA)) ** GAMMA } : {}) };
}

/**
 * Add what just happened to a lesson's memory of recent frames. Goals such as "the LED blinked"
 * expect frames of about 16 ms of simulated time. In slow motion, or when stepping, many short
 * ones arrive instead, so those are averaged into one of the usual length: the memory then covers
 * as much time, and a dimmed LED looks dim rather than flickering, exactly as at full speed.
 */
export function addFrame(trace: Frame[], frame: Frame, since: number, max = MAX): Frame[] {
  const last = trace[trace.length - 1] as Open | undefined;
  // Holding or letting go of a button always starts a new frame, so neither gets smeared.
  if (last?.from !== undefined && last.t === since && last.pressed === frame.pressed && last.t - last.from < SPAN && frame.t - last.from < 2 * SPAN) {
    const share = (frame.t - last.t) / (frame.t - last.from);
    const parts: Frame["parts"] = {};
    for (const [id, p] of Object.entries(frame.parts)) parts[id] = last.parts[id] ? blend(last.parts[id], p, share) : p;
    return [...trace.slice(0, -1), { ...frame, parts, amps: (last.amps ?? 0) * (1 - share) + (frame.amps ?? 0) * share, alarm: last.alarm || frame.alarm, from: last.from } as Open];
  }
  const short = frame.t > since && frame.t - since < SPAN * 0.7;
  return [...trace.slice(-(max - 1)), short ? ({ ...frame, from: since } as Open) : frame];
}
