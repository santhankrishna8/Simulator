import { Engine, type Snapshot } from "../engine";
import { EXAMPLES } from "../examples";
import type { Doc, Part } from "../model";
import { PREBUILT } from "../prebuilt.generated";

/** Test helpers: a bench wired with one-line descriptions, or an example, and a way to run it. */

export function bench(doc: Doc, hex?: string) {
  const engine = new Engine();
  if (hex) engine.loadProgram(hex);
  let pressed = new Set<string>();
  const out = {
    doc, engine, serial: "",
    run(seconds: number, each?: (s: Snapshot) => void): Snapshot {
      let s!: Snapshot;
      for (let k = 0; k < Math.max(1, Math.round(seconds / 0.01)); k++) {
        s = engine.advance(doc, pressed, 0.01);
        out.serial += engine.takeSerial();
        each?.(s);
      }
      return s;
    },
    press: (...ids: string[]) => { pressed = new Set(ids); },
    prop: (id: string, key: string, v: number | string) => { doc.parts.find((p) => p.id === id)!.props[key] = v; },
    unwire: (id: string, pin: string) => { doc.wires = doc.wires.filter((w) => ![w.a, w.b].some((e) => e.part === id && e.pin === pin)); },
    remove: (id: string) => {
      doc.parts = doc.parts.filter((p) => p.id !== id);
      doc.wires = doc.wires.filter((w) => w.a.part !== id && w.b.part !== id);
    },
  };
  return out;
}

export const example = (id: string) => bench(structuredClone(EXAMPLES.find((e) => e.id === id)!.doc), PREBUILT[id]);

/** `parts` are "id": [type, props]; `wires` are "part.pin part.pin" pairs. Nothing sits on a breadboard. */
export function circuit(parts: Record<string, [Part["type"], Part["props"]?]>, wires: string[], hex?: string) {
  let x = 0;
  const doc: Doc = {
    parts: Object.entries(parts).map(([id, [type, props]]) => ({ id, type, x: (x += 60), y: 200, rot: 0, props: props ?? {} })),
    wires: wires.map((text, i) => {
      const [a, b] = text.split(" ").map((r) => ({ part: r.split(".")[0], pin: r.split(".")[1] }));
      return { id: `w${i}`, a, b, color: "" };
    }),
  };
  return bench(doc, hex);
}

export const serious = (s: Snapshot) => s.warnings.filter((w) => w.level !== "info").map((w) => w.title);
export const titles = (s: Snapshot) => s.warnings.map((w) => w.title).join("; ");
