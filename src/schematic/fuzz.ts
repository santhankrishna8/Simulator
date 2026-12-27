/** Random but repeatable circuits, for tests. Most are nonsense, as real first attempts can be. */
import { CATALOG, CATALOG_LIST, type PartType } from "@/sim/catalog";
import type { Doc, Part, PinRef, Wire } from "@/sim/model";

const pin = (ref: string): PinRef => ({ part: ref.split(".")[0], pin: ref.split(".")[1] });

/** Parts far apart from each other, joined only by the wires given as "r1.a-led1.anode". */
export function circuit(parts: Part[], wires: string[]): Doc {
  return {
    parts: parts.map((p, i) => ({ ...p, x: i * 200 })),
    wires: wires.map((w, i): Wire => ({ id: `w${i}`, a: pin(w.split("-")[0]), b: pin(w.split("-")[1]), color: "#000" })),
  };
}

export const part = (id: string, type: string, props: Part["props"] = {}): Part => ({ id, type: type as PartType, x: 0, y: 0, rot: 0, props: { ...CATALOG[type as PartType]?.defaults, ...props } });

/** A small repeatable random number source. */
function dice(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

const COMMON = ["resistor", "led", "button", "npn", "pot", "capacitor", "switch", "diode", "nmos", "zener", "inductor"];

export function fuzz(board: boolean, seed: number): Doc {
  const types = CATALOG_LIST.map((d) => d.type).filter((t) => t !== "breadboard" && t !== "uno");
  const r = dice(seed * 7919);
  const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)];
  const parts = [board ? part("u", "uno") : part("b", "battery9v")];
  const size = 2 + Math.floor(r() * 9);
  for (let i = 0; i < size; i++) parts.push(part(`p${i}`, r() < 0.6 ? pick(COMMON) : pick(types)));
  const wires: string[] = [];
  for (let i = 0; i < size * 2.2; i++) {
    const a = pick(parts), b = pick(parts);
    wires.push(`${a.id}.${pick(CATALOG[a.type].pins).id}-${b.id}.${pick(CATALOG[b.type].pins).id}`);
  }
  return circuit(parts, wires);
}
