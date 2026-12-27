import type { Snapshot } from "@/sim/engine";
import type { Doc } from "@/sim/model";
import type { Frame } from "./types";

/** What goals about behaviour over time remember of one rendered frame. */
export function frameOf(snap: Snapshot, doc: Doc, pressed: boolean, serial: string): Frame {
  let amps = 0;
  for (const p of Object.values(snap.parts)) {
    if (p.uno) for (const pin of Object.values(p.uno.pins)) amps = Math.max(amps, Math.abs(pin.i));
  }
  return {
    t: snap.time,
    pressed,
    parts: Object.fromEntries(
      Object.entries(snap.parts).map(([id, p]) => [id, { i: p.i, v: p.v, glow: p.glow, on: p.on, deg: p.deg, l: p.uno?.l, burned: p.burned, sounding: p.sounding }]),
    ),
    doc,
    serial,
    amps,
    alarm: snap.warnings.some((w) => w.level !== "info"),
  };
}
