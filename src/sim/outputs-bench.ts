/** Test helper: a bench that runs one Arduino example or a freshly compiled sketch. */
import { existsSync } from "node:fs";
import { ROOT, compile } from "../../compile-service/compile.mjs";
import { Engine, type Snapshot } from "./engine";
import { EXAMPLES } from "./examples";
import type { Doc } from "./model";
import { PREBUILT } from "./prebuilt.generated";

/** Tests that compile their own sketch are skipped where the Arduino toolchain is not installed. */
export const hasCompiler = existsSync(`${ROOT}/build/lib-Stepper.a`);

export async function hexOf(sketch: string): Promise<string> {
  const r = await compile(sketch);
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r.hex;
}

export const exampleDoc = (id: string): Doc => structuredClone(EXAMPLES.find((e) => e.id === id)!.doc);

export function bench(doc: Doc, hex: string | null) {
  const engine = new Engine();
  if (hex) engine.loadProgram(hex);
  let pressed = new Set<string>();
  let serial = "";
  return {
    doc, engine,
    run(seconds: number, each?: (s: Snapshot) => void) {
      let s!: Snapshot;
      for (let k = 0; k < Math.round(seconds / 0.01); k++) {
        s = engine.advance(doc, pressed, 0.01);
        serial += engine.takeSerial();
        each?.(s);
      }
      return s;
    },
    press: (...ids: string[]) => { pressed = new Set(ids); },
    prop: (part: string, key: string, v: number | string) => { doc.parts.find((p) => p.id === part)!.props[key] = v; },
    unwire: (part: string, pin: string) => { doc.wires = doc.wires.filter((w) => ![w.a, w.b].some((e) => e.part === part && e.pin === pin)); },
    /** Move the end of the wire at one pin to another pin. */
    rewire: (part: string, pin: string, to: { part: string; pin: string }) => {
      for (const w of doc.wires) for (const end of [w.a, w.b]) if (end.part === part && end.pin === pin) Object.assign(end, to);
    },
    get serial() { return serial; },
  };
}

export const runExample = (id: string) => bench(exampleDoc(id), PREBUILT[id]);
export const titles = (s: Snapshot) => s.warnings.map((w) => w.title);
export const serious = (s: Snapshot) => s.warnings.filter((w) => w.level !== "info").map((w) => w.title);
