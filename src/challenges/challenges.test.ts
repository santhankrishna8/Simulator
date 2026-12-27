import { describe, expect, it } from "vitest";
import { play } from "@/lessons/harness";
import { lessonById } from "@/lessons";
import type { Demo, LessonState } from "@/lessons/types";
import { add, BLACK, hole, RED, wire, withProp, without, YELLOW } from "@/lessons/author";
import { collides, refPos, type Doc } from "@/sim/model";
import { SKETCHES } from "@/sim/sketches.mjs";
import { PREBUILT as EXAMPLE_HEX } from "@/sim/prebuilt.generated";
import { CHALLENGES, challengeById } from "./index";
import { PREBUILT } from "./prebuilt.generated";
import { CHALLENGE_SKETCHES } from "./sketches.mjs";
import { PREBUILT as WRONG_HEX } from "./wrong.generated";
import { WRONG_SKETCHES } from "./wrong.mjs";

const step = (id: string) => lessonById(id)!.steps[0];
const hexFor = (code: string) => {
  const id = Object.keys(CHALLENGE_SKETCHES).find((k) => CHALLENGE_SKETCHES[k as keyof typeof CHALLENGE_SKETCHES] === code);
  return id && PREBUILT[id];
};

/** Try a bench out the way its challenge asks. Returns the goals not met at the end, and whether all were met at any time. */
function attempt(id: string, state: LessonState, opts: { hex?: string; demo?: (d: Demo) => void } = {}) {
  const s = { ...step(id), ...(opts.demo ? { demo: opts.demo } : {}) };
  const { result, ever, ctx } = play(state, s, { arrived: false, hex: opts.hex ?? hexFor(state.code) });
  return { missing: s.goals.filter((_, i) => !result!.passed[i]).map((g) => g.label), ever, ctx, met: s.goals.filter((_, i) => result!.passed[i]).map((g) => g.label) };
}

interface Wrong {
  what: string;
  state?: (s: LessonState) => LessonState;
  hex?: string;
  /** A goal that must be among those not met: the reason it is wrong. */
  why: string;
  demo?: (d: Demo) => void;
}
const circuit = (change: (d: Doc) => Doc) => (s: LessonState): LessonState => ({ ...s, doc: change(s.doc) });
const rewire = (d: Doc, drop: string, ...wires: Doc["wires"]) => {
  expect(d.wires.some((w) => w.id === drop), `no wire ${drop}`).toBe(true);
  return { ...d, wires: [...d.wires.filter((w) => w.id !== drop), ...wires] };
};

const WRONG: Record<string, Wrong[]> = {
  "c-gentle": [
    { what: "too small a resistor", state: circuit((d) => withProp(d, "r1", "ohms", 330)), why: "Between 5 and 15 mA flows through it" },
    { what: "far too big a resistor", state: circuit((d) => withProp(d, "r1", "ohms", 100000)), why: "The LED is lit" },
    { what: "no resistor", state: circuit((d) => add(d, [], [wire(hole(8, 14), hole(12, 14), RED)])), why: "Nothing goes over its limits" },
  ],
  "c-two-for-one": [
    {
      what: "two LEDs side by side", why: "The battery supplies no more than one LED uses",
      state: () => {
        const one = challengeById("c-gentle")!.solution.doc;
        const second = one.parts.filter((p) => p.id === "r1" || p.id === "led1").map((p) => ({ ...p, id: `${p.id}b`, x: p.x + 9 }));
        return { doc: add(one, second, [wire(hole(17, 15), hole(17, 17), RED), wire(hole(22, 15), hole(22, 18), BLACK)]), code: "" };
      },
    },
  ],
  "c-dimmer": [
    { what: "no resistor besides the potentiometer", state: circuit((d) => add(d, [], [wire(hole(13, 13), hole(17, 13), YELLOW)])), why: "Nothing goes over its limits" },
    { what: "a potentiometer too small to dim", state: circuit((d) => withProp(d, "pot1", "ohms", 500)), why: "Bright at one end (8 mA) and faint at the other (3 mA)" },
    { what: "the knob never turned", demo: (d) => d.run(2), why: "You have turned the knob to both ends" },
  ],
  "c-afterglow": [
    { what: "no capacitor", state: circuit((d) => without(d, "cap")), why: "It still glows one second after you let go" },
    { what: "a small capacitor", state: circuit((d) => withProp(d, "cap", "farads", 1e-5)), why: "It still glows one second after you let go" },
    { what: "a light that never goes off", state: circuit((d) => add(d, [], [wire(hole(14, 13), hole(15, 17), RED)])), why: "It is dark within ten seconds" },
  ],
  "c-helper": [
    { what: "the button straight in the LED's path", why: "Less than 2 mA flows through the button", state: () => {
      const one = challengeById("c-gentle")!.solution.doc;
      return { doc: add(rewire(one, "lw-bb.8_15-bb.8_17", wire(hole(8, 15), hole(20, 15), YELLOW), wire(hole(22, 15), hole(22, 17), RED)), [{ id: "btn", type: "button", x: 20, y: 8, rot: 0, props: {} }]), code: "" };
    } },
    { what: "a base resistor that is too small", state: circuit((d) => withProp(d, "rb", "ohms", 1000)), why: "Less than 2 mA flows through the button" },
  ],
  "c-stairs": [
    { what: "switches one after another", state: circuit((d) => ({ ...d, wires: d.wires.filter((w) => w.id !== "lw-bb.6_14-bb.12_14") })), why: "Flipping either switch always changes the light" },
    { what: "only two combinations tried", demo: (d) => { d.run(0.4); d.setProp("switch", "pos", 1, 0); d.run(0.4); }, why: "You have tried all four combinations of two switches" },
  ],
  "c-twice": [
    { what: "the Blink example, on this pin", hex: EXAMPLE_HEX.blink, state: (s) => ({ doc: rewire(s.doc, "lw-uno.d8-bb.8_15", wire({ part: "uno", pin: "d13" }, hole(8, 15), RED)), code: SKETCHES.blink }), why: "It flashes twice a second" },
    { what: "a little too fast", hex: EXAMPLE_HEX.blinkfast, state: (s) => ({ doc: rewire(s.doc, "lw-uno.d8-bb.8_15", wire({ part: "uno", pin: "d13" }, hole(8, 15), RED)), code: SKETCHES.blinkfast }), why: "It flashes twice a second" },
    { what: "the LED in backwards", state: circuit((d) => ({ ...d, parts: d.parts.map((p) => (p.id === "led1" ? { ...p, x: p.x + 1, rot: 2 as const } : p)) })), why: "An LED on the bench is flashing" },
  ],
  "c-steady": [
    { what: "the bench as it was", state: () => challengeById("c-steady")!.start, why: "No pin has carried more than 20 mA" },
    { what: "LEDs too faint", state: circuit((d) => withProp(withProp(d, "r1", "ohms", 1000), "r2", "ohms", 1000)), why: "Two LEDs are lit, with 6 mA or more through each" },
  ],
  "c-toggle": [
    { what: "a light that is on only while held", hex: EXAMPLE_HEX.button, why: "One press changes the light, and it stays that way" },
    { what: "flickering while held", hex: WRONG_HEX.flicker, why: "The next press changes it back" },
  ],
  "c-traffic": [
    { what: "red before yellow", hex: WRONG_HEX.order, why: "They go green, yellow, red, green" },
    { what: "yellow as long as the rest", hex: WRONG_HEX.slowYellow, why: "Yellow is the shortest" },
    { what: "lights left on", hex: WRONG_HEX.leftOn, why: "Exactly one is lit at a time" },
  ],
  "c-night": [
    { what: "the wrong way round", hex: WRONG_HEX.daylight, why: "Lit in the dark" },
    { what: "no resistor to ground", state: circuit((d) => without(d, "rd")), why: "Lit in the dark" },
  ],
  "c-count": [
    { what: "counting all the time it is held", hex: WRONG_HEX.repeats, why: "Each press prints one number, one higher than the last" },
    { what: "counting without the button", hex: WRONG_HEX.timer, why: "Each press prints one number, one higher than the last" },
  ],
  "c-sos": [
    { what: "OSO", hex: WRONG_HEX.oso, why: "Three short, three long, three short flashes" },
    { what: "no pauses between letters", hex: WRONG_HEX.noGaps, why: "Longer pauses between the letters" },
  ],
  "c-parking": [
    { what: "warning when far away", hex: WRONG_HEX.farAway, why: "It is quiet from 25 to 100 cm" },
    { what: "microseconds taken for centimetres", hex: WRONG_HEX.noMath, why: "It warns at 15 cm or less" },
  ],
  "c-rhythms": [{ what: "one LED waiting for the other", hex: WRONG_HEX.turns, why: "Another flashes four times a second" }],
};

describe("challenges", () => {
  it("are complete", () => {
    expect(CHALLENGES.length).toBe(15);
    expect(new Set(CHALLENGES.map((c) => c.id)).size).toBe(CHALLENGES.length);
    for (const c of CHALLENGES) {
      expect(c.hints.length, c.id).toBeGreaterThanOrEqual(2);
      expect(c.goals.some((g) => g.latch), c.id).toBe(false);
      expect(WRONG[c.id]?.length, `${c.id} needs a wrong answer`).toBeGreaterThan(0);
      if (c.track === "arduino") expect(hexFor(c.solution.code), c.id).toBeTruthy();
    }
    for (const w of Object.values(WRONG).flat()) if ("hex" in w) expect(w.hex, w.what).toBeTruthy();
    const right = Object.values(CHALLENGE_SKETCHES);
    for (const [k, code] of Object.entries(WRONG_SKETCHES)) expect(right.includes(code), `${k} is not wrong`).toBe(false);
  });

  for (const c of CHALLENGES) {
    describe(c.title, () => {
      it("has clean benches", () => {
        for (const { doc } of [c.start, c.solution]) {
          for (const p of doc.parts) expect(collides(doc, p), p.id).toBe(false);
          const ends = doc.wires.flatMap((w) => [w.a, w.b]);
          for (const e of ends) expect(refPos(doc, e), `${e.part}.${e.pin}`).not.toBeNull();
          expect(new Set(ends.filter((e) => e.part === "bb").map((e) => e.pin)).size, "two wires in one hole").toBe(ends.filter((e) => e.part === "bb").length);
        }
      });
      it("is not done before you begin", () => {
        expect(attempt(c.id, c.start).ever).toBe(false);
      });
      it("accepts the model solution", { timeout: 60_000 }, () => {
        const { missing, ctx } = attempt(c.id, c.solution);
        expect(missing).toEqual([]);
        expect((typeof c.after === "string" ? c.after : c.after(ctx)).length).toBeGreaterThan(40);
      });
      for (const w of WRONG[c.id]) {
        it(`does not accept ${w.what}`, { timeout: 60_000 }, () => {
          const r = attempt(c.id, w.state ? w.state(c.solution) : c.solution, { hex: w.hex, demo: w.demo });
          expect(r.ever).toBe(false);
          expect(r.missing).toContain(w.why);
        });
      }
    });
  }
});
