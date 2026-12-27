import { expect, it, describe } from "vitest";
import { Engine, type Snapshot } from "./engine";
import { EXAMPLES } from "./examples";
import { collides, type Doc } from "./model";
import { PREBUILT } from "./prebuilt.generated";

/** An example on a bench of its own. `hex` replaces its sketch. */
function boot(id: string, change?: (d: Doc) => void, hex = PREBUILT[id]) {
  const doc = structuredClone(EXAMPLES.find((e) => e.id === id)!.doc);
  change?.(doc);
  const engine = new Engine();
  engine.loadProgram(hex);
  let pressed = new Set<string>();
  let serial = "";
  return {
    doc,
    run: (seconds: number, each?: (s: Snapshot) => void) => {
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
    /** The last full line printed. */
    get line() { return serial.split(/\r?\n/).at(-2) ?? ""; },
    get serial() { return serial; },
  };
}
const unwire = (d: Doc, part: string, pin: string) => { d.wires = d.wires.filter((w) => ![w.a, w.b].some((e) => e.part === part && e.pin === pin)); };
const titles = (s: Snapshot) => s.warnings.map((w) => w.title);

it("the examples have clean wiring and no warnings", () => {
  for (const id of ["joystick"]) {
    const t = boot(id);
    for (const p of t.doc.parts) expect(collides(t.doc, p), `${id}/${p.id}`).toBe(false);
    expect(titles(t.run(0.3)), id).toEqual([]);
  }
});

describe("joystick", () => {
  const axes = (line: string) => /x (\d+)  y (\d+)/.exec(line)!.slice(1).map(Number);
  it("rests in the middle and follows the stick on both axes", () => {
    const t = boot("joystick");
    t.run(0.3);
    expect(axes(t.line).every((v) => Math.abs(v - 512) <= 2)).toBe(true);
    t.prop("joy", "x", -100);
    t.prop("joy", "y", 100);
    t.run(0.4);
    expect(axes(t.line)[0]).toBeLessThan(3);
    expect(axes(t.line)[1]).toBeGreaterThan(1020);
    expect(t.line).toContain("left  down");
    t.prop("joy", "x", 50);
    t.prop("joy", "y", -50);
    t.run(0.4);
    expect(Math.abs(axes(t.line)[0] - 767)).toBeLessThan(4);
    expect(Math.abs(axes(t.line)[1] - 256)).toBeLessThan(4);
  });
  it("closes its switch only while pushed", () => {
    const t = boot("joystick");
    t.run(0.3);
    expect(t.line).not.toContain("pushed");
    t.press("joy");
    expect(t.run(0.4).parts.uno.uno!.l).toBe(true);
    expect(t.line).toContain("pushed");
    t.press();
    t.run(0.4);
    expect(t.line).not.toContain("pushed");
  });
  it("reads full scale everywhere without GND, and says why", () => {
    const t = boot("joystick", (d) => unwire(d, "joy", "gnd"));
    const s = t.run(0.3);
    expect(Math.min(...axes(t.line))).toBeGreaterThan(1020);
    expect(titles(s)).toContain("Joystick has no power");
  });
  it("points out a switch with no pull-up", () => {
    // The knob example never sets up pin 2, so it stays a plain input.
    const t = boot("joystick", undefined, PREBUILT.knob);
    expect(titles(t.run(0.1))).toContain("The joystick's switch needs a pull-up");
    t.press("joy");
    expect(titles(t.run(0.1))).toEqual([]);
  });
});
