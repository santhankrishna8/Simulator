import { describe, expect, it } from "vitest";
import type { Doc } from "@/sim/model";
import { SKETCHES } from "@/sim/sketches.mjs";
import { evaluateStep } from "./evaluate";
import { play } from "./harness";
import { lessonById, solutionChain } from "./index";
import { buildNets } from "./nets";
import type { Demo, LessonState } from "./types";

/** Typical wrong answers to the device lessons, and which goals they leave unticked. */

const stepOf = (id: string, n: number) => lessonById(id)!.steps[n - 1];
/** The bench and sketch once step `n` is done correctly. */
const solved = (id: string, n: number): LessonState => structuredClone(solutionChain(lessonById(id)!)[n]);

/** Goals ticked on a bench that is not running. */
const still = (id: string, n: number, state: LessonState, serial = "") => {
  const ctx = {
    doc: state.doc, nets: buildNets(state.doc), snap: null, code: state.code, build: { status: "idle", diagnostics: [] },
    builtCode: null, serial, running: false, trace: [],
  } as never;
  return evaluateStep(stepOf(id, n), ctx).passed;
};
/** Goals ticked after running a bench, with something else done than the step's own demo. */
const ran = (id: string, n: number, state: LessonState, demo = stepOf(id, n).demo!) => play(state, { ...stepOf(id, n), demo }, { arrived: false }).result!.passed;

/** Swap where the wires from two of a part's pins (or two breadboard holes) go. */
const crossed = (doc: Doc, id: string, a: string, b: string): Doc => ({
  ...doc,
  wires: doc.wires.map((w) => {
    const end = (e: typeof w.a) => (e.part === id && (e.pin === a || e.pin === b) ? { ...e, pin: e.pin === a ? b : a } : e);
    return { ...w, a: end(w.a), b: end(w.b) };
  }),
});

const long = { timeout: 60_000 };

describe("DHT11 lesson", () => {
  it("rejects DATA on the wrong pin", () => {
    const s = solved("dht11", 2);
    s.doc = crossed(s.doc, "uno", "d2", "d3");
    expect(still("dht11", 2, s)).toEqual([false]);
  });
  it("rejects + and − the wrong way round", () => {
    const s = solved("dht11", 1);
    s.doc = crossed(s.doc, "dht", "vcc", "gnd");
    expect(still("dht11", 1, s)).toEqual([true, false, false]);
  });
  it("wants a reading that followed the sliders", long, () => {
    expect(ran("dht11", 4, solved("dht11", 4), (d) => d.run(2.4))).toEqual([true, true, false, false]);
  });
  it("wants five bytes whose checksum fits", () => {
    const s = solved("dht11", 5);
    expect(still("dht11", 5, s, "Bytes: 45 0 22 0 67 \n").at(-1)).toBe(true);
    expect(still("dht11", 5, s, "Bytes: 45 0 22 0 66 \n").at(-1)).toBe(false);
    expect(still("dht11", 5, s, "Bytes: 46 0 21 0 67 \n").at(-1)).toBe(false); // adds up, but is not what was sent
    expect(still("dht11", 5, s, "45.00 22.00\n").at(-1)).toBe(false);
  });
  it("does not count a fault that was never made, or never mended", long, () => {
    expect(still("dht11", 6, solved("dht11", 6), "No answer.\n")[0]).toBe(false); // DATA is still connected
    expect(ran("dht11", 6, solved("dht11", 6), (d) => { d.unplug("dht11", "data"); d.run(2.4); })).toEqual([true, false, false]);
  });
});

describe("light strip lesson", () => {
  it("rejects DIN on another pin", () => {
    const s = solved("neopixel", 1);
    s.doc = crossed(s.doc, "uno", "d6", "d5");
    expect(still("neopixel", 1, s)).toEqual([true, true, true, false]);
  });
  it("rejects colours that are set but never sent", () => {
    const s = solved("neopixel", 2);
    s.code = s.code.replace("strip.show();", "");
    expect(still("neopixel", 2, s)).toEqual([true, true, true, false]);
  });
  it("tells the wrong colour order from the right one", long, () => {
    expect(ran("neopixel", 3, solved("neopixel", 4))).toEqual([true, true, false, false, true, true]);
    expect(ran("neopixel", 4, solved("neopixel", 3))).toEqual([false, true, false, false]);
  });
  it("does not take a whole lit strip for a single dot", long, () => {
    expect(ran("neopixel", 5, { ...solved("neopixel", 5), code: SKETCHES.rainbow })).toEqual([true, true, true, false, false]);
  });
  it("wants white, and wants it dim", () => {
    const s = solved("neopixel", 6);
    const at = (v: number, mA: number) =>
      evaluateStep(stepOf("neopixel", 6), {
        doc: s.doc, nets: buildNets(s.doc), code: s.code, build: { status: "ok", diagnostics: [] }, builtCode: s.code, serial: "", running: true, trace: [],
        snap: { parts: { strip: { v: 5, i: 0, p: 0, pixels: Array(8).fill([v, v, v]), extra: { "Current drawn": `${mA} mA` } } } },
      } as never).passed.at(-1);
    expect(at(40, 83)).toBe(true);
    expect(at(255, 488)).toBe(false);
    expect(at(0, 8)).toBe(false);
  });
});

describe("keypad lesson", () => {
  it("rejects rows wired in reverse", () => {
    const s = solved("keypad", 1);
    s.doc = crossed(crossed(s.doc, "pad", "r1", "r4"), "pad", "r2", "r3");
    expect(still("keypad", 1, s)).toEqual([false, false, false, false]);
  });
  it("rejects columns that are never let go", () => {
    const s = solved("keypad", 3);
    s.code = s.code.replace("pinMode(COL_PINS[c], INPUT);", "");
    expect(still("keypad", 3, s)).toEqual([true, true, true, false, true]);
  });
  it("wants the right keys", long, () => {
    expect(ran("keypad", 4, solved("keypad", 4), (d) => { d.holdKeys("9"); d.run(0.6); })).toEqual([true, true, false, false]);
  });
  it("sees no ghost for two keys, or for three in a row", long, () => {
    const hold = (keys: string) => (d: Demo) => { d.holdKeys(keys); d.run(1); };
    expect(ran("keypad", 5, solved("keypad", 5), hold("12"))).toEqual([false, false]);
    expect(ran("keypad", 5, solved("keypad", 5), hold("123"))).toEqual([true, false]);
    // A key let go of just before is not a ghost either.
    expect(ran("keypad", 5, solved("keypad", 5), (d) => { d.holdKeys("5"); d.run(1); d.holdKeys("123"); d.run(1); })).toEqual([true, false]);
  });
  it("finds the ghost of any rectangle", long, () => {
    expect(ran("keypad", 5, solved("keypad", 5), (d) => { d.holdKeys("50#"); d.run(1.2); })).toEqual([true, true]); // 6
  });
  it("wants a code of your own, tried both ways", long, () => {
    const s = solved("keypad", 6);
    expect(still("keypad", 6, { ...s, code: SKETCHES.codelock }).slice(0, 2)).toEqual([true, false]);
    const type = (keys: string) => (d: Demo) => { for (const k of keys) { d.holdKeys(k); d.run(0.08); d.holdKeys(""); d.run(0.08); } };
    expect(ran("keypad", 6, s, type("1234#")).slice(-2)).toEqual([true, false]);
    expect(ran("keypad", 6, s, type("2580#")).slice(-2)).toEqual([false, true]);
  });
});

describe("shift register lesson", () => {
  it("rejects OE and SRCLR on the wrong rails", () => {
    const s = solved("shiftreg", 1);
    s.doc = { ...s.doc, wires: s.doc.wires.map((w) => (w.b.pin === "8_1" ? { ...w, b: { ...w.b, pin: "8_2" } } : w.b.pin === "5_2" ? { ...w, b: { ...w.b, pin: "5_1" } } : w)) };
    expect(still("shiftreg", 1, s)).toEqual([true, true, false, false]);
  });
  it("rejects clock and latch swapped, in the wiring and in what the LEDs show", long, () => {
    const s = solved("shiftreg", 4);
    s.doc = crossed(s.doc, "uno", "d12", "d8");
    expect(still("shiftreg", 2, s)).toEqual([true, false, false]);
    expect(ran("shiftreg", 4, s).at(-1)).toBe(false);
  });
  it("rejects a byte sent back to front", () => {
    const s = solved("shiftreg", 3);
    s.code = s.code.replace("MSBFIRST", "LSBFIRST");
    expect(still("shiftreg", 3, s)).toEqual([true, false, true]);
  });
  it("wants the bits slow enough to see", long, () => {
    expect(ran("shiftreg", 5, { ...solved("shiftreg", 5), code: SKETCHES.shiftpattern }).slice(-2)).toEqual([false, false]);
  });
  it("does not call the LEDs frozen while the latch still works", long, () => {
    expect(ran("shiftreg", 6, solved("shiftreg", 6), (d) => d.run(6))).toEqual([false, true]);
  });
});

describe("clock lesson", () => {
  it("rejects SDA and SCL swapped", () => {
    const s = solved("rtc", 2);
    s.doc = crossed(s.doc, "rtc", "sda", "scl");
    expect(still("rtc", 2, s)).toEqual([false, false]);
  });
  it("rejects a sketch that sets the clock on every start", () => {
    const s = solved("rtc", 3);
    s.code = s.code.replace("if (rtc.lostPower())", "");
    expect(still("rtc", 3, s)).toEqual([true, true, false, true]);
  });
  it("wants the time the clock really holds", long, () => {
    const s = solved("rtc", 4);
    s.doc.wires = s.doc.wires.filter((w) => w.a.pin !== "sda");
    expect(ran("rtc", 4, s)).toEqual([true, true, false, false]);
  });
  it("wants the clock set after the new battery goes in", long, () => {
    // Changing the battery alone does not run setup() again, so the clock sits in the year 2000.
    expect(ran("rtc", 5, solved("rtc", 4), (d) => { d.run(1.5); d.setProp("rtc", "start", "lost"); d.run(2.2); })).toEqual([true, true, false]);
  });
  it("is not fooled by the last frame of the old clock", () => {
    // The setting reaches the lesson a moment before the simulation answers it.
    const s = solved("rtc", 5);
    const now = "2026-05-04 10:00:00";
    const passed = evaluateStep(stepOf("rtc", 5), {
      doc: s.doc, nets: buildNets(s.doc), code: s.code, build: { status: "ok", diagnostics: [] }, builtCode: s.code, serial: `${now}\n`, running: true, trace: [],
      snap: { parts: { rtc: { v: 5, i: 0, p: 0, extra: { "Clock reads": now, "Time was lost": "No" } } } },
    } as never).passed;
    expect(passed).toEqual([true, true, false]);
  });
  it("wants a real power cut", long, () => {
    expect(ran("rtc", 6, solved("rtc", 6), (d) => d.run(4))).toEqual([true, true, false, false]);
    // Restarting the count without the clock moving on is not a power cut.
    expect(still("rtc", 6, solved("rtc", 6), "Running for 5 s   Clock: 12:00:05\nRunning for 0 s   Clock: 12:00:00\n").at(-1)).toBe(false);
  });
});
