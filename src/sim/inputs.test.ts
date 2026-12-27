import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { compile, ROOT } from "../../compile-service/compile.mjs";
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
  for (const id of ["joystick", "encoder"]) {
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

describe("rotary encoder", () => {
  const turn = (t: ReturnType<typeof boot>, to: number) => {
    t.prop("knob", "turns", to);
    t.run(0.3);
  };
  it("is counted by an interrupt in both directions, and its push goes back to zero", () => {
    const t = boot("encoder");
    t.run(0.05);
    expect(t.line).toBe("Clicks: 0");
    turn(t, 5);
    expect(t.serial).toContain("Clicks: 1\r\nClicks: 2\r\nClicks: 3\r\nClicks: 4\r\nClicks: 5\r\n");
    turn(t, -3);
    expect(t.line).toBe("Clicks: -3");
    t.press("knob");
    t.run(0.1);
    expect(t.line).toBe("Clicks: 0");
  });
  it("starts from wherever the knob was left, and never loses clicks from a fast spin", () => {
    const t = boot("encoder", (d) => { d.parts.find((p) => p.id === "knob")!.props.turns = 40; });
    t.run(0.05);
    expect(t.line).toBe("Clicks: 0");
    t.prop("knob", "turns", 100);
    t.run(1.6);
    expect(t.line).toBe("Clicks: 60");
  });
  it("counts backwards with CLK and DT swapped", () => {
    const t = boot("encoder", (d) => {
      for (const w of d.wires) if (w.a.pin === "clk" || w.a.pin === "dt") w.a.pin = w.a.pin === "clk" ? "dt" : "clk";
    });
    t.run(0.05);
    turn(t, 4);
    expect(t.line).toBe("Clicks: -4");
  });
  it("counts nothing without GND, and says why", () => {
    const t = boot("encoder", (d) => unwire(d, "knob", "gnd"));
    t.run(0.05);
    t.prop("knob", "turns", 4);
    const s = t.run(0.3);
    expect(t.line).toBe("Clicks: 0");
    expect(titles(s)).toContain("Rotary encoder has no power");
  });

  describe.skipIf(!existsSync(`${ROOT}/build/core.a`))("with other kinds of sketch", () => {
    const build = async (sketch: string) => {
      const r = await compile(sketch);
      if (!r.ok) throw new Error(JSON.stringify(r.diagnostics));
      return r.hex;
    };
    it("polling for a change on CLK counts every click once", async () => {
      const hex = await build(`int counter = 0, last;
void setup() { Serial.begin(9600); pinMode(2, INPUT); pinMode(3, INPUT); last = digitalRead(2); }
void loop() {
  int clk = digitalRead(2);
  if (clk != last && clk == LOW) {
    if (digitalRead(3) != clk) counter++; else counter--;
    Serial.print("Position: "); Serial.println(counter);
  }
  last = clk;
  delay(1);
}`);
      const t = boot("encoder", undefined, hex);
      t.run(0.05);
      turn(t, 7);
      expect(t.line).toBe("Position: 7");
      turn(t, 2);
      expect(t.line).toBe("Position: 2");
    });
    it("a full quadrature decoder on both pins sees four clean steps a click", async () => {
      const hex = await build(`const int8_t STEP[16] = { 0, -1, 1, 2, 1, 0, 2, -1, -1, 2, 0, 1, 2, 1, -1, 0 };
volatile int steps = 0, bad = 0;
volatile byte state = 3;
void change() {
  state = ((state << 2) | (digitalRead(2) << 1) | digitalRead(3)) & 15;
  if (STEP[state] == 2) bad++; else steps += STEP[state];
}
void setup() {
  Serial.begin(9600);
  attachInterrupt(0, change, CHANGE);
  attachInterrupt(1, change, CHANGE);
}
void loop() { Serial.print(steps); Serial.print(" bad "); Serial.println(bad); delay(20); }`);
      const t = boot("encoder", undefined, hex);
      t.run(0.05);
      turn(t, 6);
      const [, right] = /^(-?\d+) bad 0$/.exec(t.line)!;
      expect(Math.abs(Number(right))).toBe(24);
      turn(t, -1);
      expect(t.line).toBe(`${-Number(right) / 6} bad 0`);
    });
  });
});
