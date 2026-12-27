import { formatSI } from "@/sim/catalog";
import type { Frame } from "@/lessons/types";
import { add, BLACK, BLUE, breadboard, doc, GREEN, hole, ORANGE, part, pin, RED, wire, YELLOW } from "@/lessons/author";
import { amps, anyGlow, calm, during, flashPeriod, glowing, leds, presses, spells, whileAt, type Press } from "./goals";
import { CHALLENGE_SKETCHES as S } from "./sketches.mjs";
import type { Challenge } from "./types";

/* ---------- benches to start from ---------- */

const powered = () =>
  doc([breadboard(), part("bat", "battery9v", -10, 18)], [wire(pin("bat", "pos"), hole(1, 17), RED), wire(pin("bat", "neg"), hole(1, 18), BLACK)]);

/** An Uno whose 5V and GND reach the bottom rails. */
const withUno = () =>
  doc([breadboard(), part("uno", "uno", -33, 0, { power: "usb" })], [wire(pin("uno", "5v"), hole(1, 17), RED), wire(pin("uno", "gnd2"), hole(1, 18), BLACK)]);

const blank = (what: string) => `// ${what}\n\nvoid setup() {\n}\n\nvoid loop() {\n}\n`;

/** A resistor and an LED from column `x` to the − rail: 5 columns wide. */
const branch = (n: number, x: number, color: string, ohms = 330, y = 0) => ({
  parts: [part(`r${n}`, "resistor", x, 12 + y, { ohms }), part(`led${n}`, "led", x + 4, 11 + y, { color })],
  wires: [wire(hole(x + 5, 15), hole((x + 5) % 6 ? x + 5 : x + 4, 18), BLACK)],
});

const button = (x = 26) => ({ parts: [part("btn", "button", x, 8)], wires: [wire(pin("uno", "d2"), hole(x, 14), YELLOW), wire(hole(x + 2, 14), hole(x + 1, 18), BLACK)] });

/** Hold the button `times` times, `held` seconds each. */
const press = (d: { run(s: number): void; press(down: boolean): void }, times: number, held = 0.3, rest = 0.6) => {
  for (let i = 0; i < times; i++) {
    d.press(true);
    d.run(held);
    d.press(false);
    d.run(rest);
  }
};

const last = <T>(a: T[]): T | undefined => a[a.length - 1];

/* ---------- circuits ---------- */

const gentle: Challenge = {
  id: "c-gentle",
  title: "Just bright enough",
  track: "circuits",
  difficulty: "Easy",
  summary: "Light an LED from 9 volts with a comfortable current.",
  task: "Light an **LED** from the 9 V battery so that **between 5 and 15 mA** flows through it: bright enough to see, and gentle enough to last for years.",
  goals: [
    during("The LED is lit", (_, c) => anyGlow(last(c.trace)!)),
    during("Between 5 and 15 mA flows through it", (fs) => {
      const f = last(fs)!;
      const lit = leds(f.doc!).filter((id) => glowing(f, id, 0.05));
      return lit.length > 0 && lit.every((id) => amps(f, id) >= 0.005 && amps(f, id) <= 0.015);
    }),
    calm,
  ],
  hints: [
    "The battery gives 9 V and a red LED uses about 2 V of it. Something else has to use up the other 7 V.",
    "Ohm's law gives the size of the resistor: 7 V ÷ 0.010 A is 700 Ω. Anything from about 500 Ω to 1.2 kΩ is fine.",
  ],
  start: { doc: powered(), code: "" },
  solution: (() => {
    const b = branch(1, 8, "red", 680);
    return { doc: add(powered(), b.parts, [...b.wires, wire(hole(8, 15), hole(8, 17), RED)]), code: "" };
  })(),
  demo: (d) => d.run(1),
  after: (c) => {
    const f = last(c.trace);
    const id = f && leds(f.doc!)[0];
    return `${f && id ? `Your LED runs at ${formatSI(amps(f, id), "A")}.` : "Your LED is comfortable."} Choosing a resistor from the voltage left over and the current you want is the most used sum in electronics.`;
  },
};

const twoForOne: Challenge = {
  id: "c-two-for-one",
  title: "Two for the price of one",
  track: "circuits",
  difficulty: "Medium",
  summary: "Light two LEDs with the current of a single one.",
  task: "Light **two LEDs** with at least 5 mA through each, but let the battery supply **no more current than one of them uses**.",
  goals: [
    during("Two LEDs are lit, with 5 mA or more through each", (fs) => {
      const f = last(fs)!;
      return leds(f.doc!).filter((id) => glowing(f, id) && amps(f, id) >= 0.005).length >= 2;
    }),
    during("The battery supplies no more than one LED uses", (fs) => {
      const f = last(fs)!;
      const most = Math.max(0, ...leds(f.doc!).map((id) => amps(f, id)));
      const supplied = f.doc!.parts.filter((p) => p.type.startsWith("battery") || p.type === "coincell").reduce((sum, p) => sum + amps(f, p.id), 0);
      return most > 0 && supplied > 0 && supplied <= most * 1.05;
    }),
    calm,
  ],
  hints: [
    "In parallel, each LED takes its own share and the shares add up. Is there a way to use the same current twice?",
    "Put them in series: the cathode of the first LED joins the anode of the second. Together they use about 4 V, so work out one resistor for the 5 V that is left.",
  ],
  start: { doc: powered(), code: "" },
  solution: {
    doc: add(
      powered(),
      [part("r1", "resistor", 8, 12, { ohms: 470 }), part("led1", "led", 12, 11, { color: "red" }), part("led2", "led", 13, 12, { color: "red" })],
      [wire(hole(8, 15), hole(8, 17), RED), wire(hole(14, 15), hole(14, 18), BLACK)],
    ),
    code: "",
  },
  demo: (d) => d.run(1),
  after: "In series the same current passes through both LEDs, one after the other. The price is voltage: each LED takes its 2 V, so a 3 V battery could not do this.",
};

const dimmer: Challenge = {
  id: "c-dimmer",
  title: "Dimmer",
  track: "circuits",
  difficulty: "Medium",
  summary: "A knob that takes an LED from bright to faint, safely.",
  task: "Use a **potentiometer** to dim an LED. With the knob at one end the LED gets **8 mA or more**, at the other **3 mA or less**, and it is never harmed on the way. Run it and turn the knob all the way to both ends.",
  goals: [
    during("You have turned the knob to both ends", (fs) => whileAt(fs, "pot", "t", (t) => t <= 0.03, 0.2).length > 0 && whileAt(fs, "pot", "t", (t) => t >= 0.97, 0.2).length > 0),
    during("Bright at one end (8 mA) and faint at the other (3 mA)", (fs) => {
      const at = (ok: (t: number) => boolean) => {
        const f = last(whileAt(fs, "pot", "t", ok, 0.2));
        return f ? Math.max(0, ...leds(f.doc!).map((id) => amps(f, id))) : NaN;
      };
      const ends = [at((t) => t <= 0.03), at((t) => t >= 0.97)];
      return Math.max(...ends) >= 0.008 && Math.min(...ends) <= 0.003;
    }),
    calm,
  ],
  hints: [
    "A potentiometer between its middle leg and one outer leg is a resistor you can turn: from nothing up to 10 kΩ. Put it in the LED's path.",
    "At one end the potentiometer is 0 Ω, so on its own it protects nothing. Keep an ordinary resistor of about 470 Ω in series with it.",
  ],
  start: { doc: powered(), code: "" },
  solution: (() => {
    const b = branch(1, 13, "red", 470);
    return { doc: add(powered(), [part("pot1", "pot", 8, 11, { ohms: 10000, t: 0.5 }), ...b.parts], [...b.wires, wire(hole(8, 15), hole(8, 17), RED), wire(hole(9, 14), hole(13, 14), YELLOW)]), code: "" };
  })(),
  demo: (d) => {
    d.run(0.6);
    d.setProp("pot", "t", 0);
    d.run(0.6);
    d.setProp("pot", "t", 1);
    d.run(0.6);
  },
  after: "The fixed resistor sets the most the LED can ever get, and the knob takes it down from there. Always ask what happens with a knob at its very end.",
};

/** Did the light do what an afterglow does after this release? */
const faded = (p: Press) => {
  const up = p.after[0].t;
  const at1 = p.after.find((f) => f.t - up >= 1);
  return { late: !!at1 && p.after.filter((f) => f.t - up <= 1).every((f) => anyGlow(f, 0.05)), dark: p.after.some((f) => f.t - up > 1 && f.t - up <= 10 && !anyGlow(f, 0.05)) };
};

const afterglow: Challenge = {
  id: "c-afterglow",
  title: "Afterglow",
  track: "circuits",
  difficulty: "Medium",
  summary: "An LED that lingers after you let go of the button.",
  task: "Make an LED that lights while a **button** is held, keeps glowing for **at least one second** after you let go, and is dark again within ten seconds. No Arduino: only parts.",
  goals: [
    during("The LED lights while the button is held", (fs) => presses(fs).some((p) => p.held.some((f) => anyGlow(f)))),
    during("It still glows one second after you let go", (fs) => presses(fs).some((p) => faded(p).late)),
    during("It is dark within ten seconds", (fs) => presses(fs).some((p) => faded(p).late && faded(p).dark)),
    calm,
  ],
  hints: [
    "Something has to store energy while the button is held, and give it back afterwards.",
    "Put a 1000 µF capacitor from the button's output to the − rail (long leg to the button), and let it feed the LED through a resistor of about 680 Ω. Seconds are roughly ohms × farads.",
  ],
  start: { doc: powered(), code: "" },
  solution: (() => {
    const b = branch(1, 14, "red", 680);
    return {
      doc: add(powered(), [part("btn", "button", 5, 8), part("cap", "capacitor", 10, 11, { farads: 0.001 }), ...b.parts], [
        ...b.wires, wire(hole(5, 14), hole(5, 17), RED), wire(hole(7, 13), hole(10, 13), YELLOW), wire(hole(11, 15), hole(11, 18), BLACK), wire(hole(10, 14), hole(14, 14), YELLOW),
      ]),
      code: "",
    };
  })(),
  demo: (d) => {
    d.run(0.6);
    d.press(true);
    d.run(1);
    d.press(false);
    d.run(8);
  },
  after: "The capacitor filled up while you held the button, and emptied through the LED afterwards. A bigger capacitor or a bigger resistor makes it last longer.",
};

const helper: Challenge = {
  id: "c-helper",
  title: "A little push",
  track: "circuits",
  difficulty: "Hard",
  summary: "A tiny current through the button controls a much bigger one.",
  task: "An LED lights with **8 mA or more** while a **button** is held, and is off when it is not. The catch: **less than 2 mA** may flow through the button.",
  goals: [
    during("The LED gets 8 mA or more while the button is held", (fs) => presses(fs).some((p) => p.held.some((f) => leds(f.doc!).some((id) => amps(f, id) >= 0.008)))),
    during("It is off when the button is not held", (fs) => {
      const ps = presses(fs);
      return ps.length > 0 && ps.every((p) => !anyGlow(p.before, 0.05) && !anyGlow(last(p.after)!, 0.05));
    }),
    during("Less than 2 mA flows through the button", (fs) => {
      const held = fs.filter((f) => f.pressed);
      return held.length > 5 && held.every((f) => f.doc!.parts.filter((p) => p.type === "button").every((p) => amps(f, p.id) < 0.002));
    }),
    calm,
  ],
  hints: [
    "Which part lets a small current switch a large one?",
    "An NPN transistor: the LED and its resistor go between + and the collector, and the emitter goes to −. The button feeds the base through a big resistor. 8 V ÷ 10 kΩ is under 1 mA.",
  ],
  start: { doc: powered(), code: "" },
  solution: {
    doc: add(
      powered(),
      [part("r1", "resistor", 4, 12, { ohms: 470 }), part("led1", "led", 8, 11, { color: "red" }), part("q1", "npn", 13, 12), part("rb", "resistor", 14, 13, { ohms: 10000 }), part("btn", "button", 21, 8)],
      [
        wire(hole(4, 15), hole(4, 17), RED), wire(hole(9, 14), hole(15, 14), YELLOW), wire(hole(13, 15), hole(13, 18), BLACK),
        wire(hole(18, 15), hole(21, 15), YELLOW), wire(hole(23, 14), hole(23, 17), RED),
      ],
    ),
    code: "",
  },
  demo: (d) => {
    d.run(0.6);
    press(d, 2);
  },
  after: "The transistor does the heavy work, and the button only tells it when. An Arduino pin drives motors and relays in just this way.",
};

const combos = (fs: Frame[]) => {
  const seen = new Map<string, boolean>();
  let state = "", since = 0;
  for (const f of fs) {
    const now = f.doc!.parts.filter((p) => p.type === "switch").map((p) => (Number(p.props.pos) ? 1 : 0)).join("");
    if (now !== state) {
      state = now;
      since = f.t;
    }
    if (now.length === 2 && f.t - since >= 0.1) seen.set(now, anyGlow(f));
  }
  return seen;
};

const stairs: Challenge = {
  id: "c-stairs",
  title: "Light on the stairs",
  track: "circuits",
  difficulty: "Hard",
  summary: "Two switches, one light, and either one always changes it.",
  task: "A staircase has a switch at the bottom and one at the top. Use **two slide switches** and an LED so that flipping **either** switch, at any time, changes the light. Run it and try all four combinations.",
  goals: [
    during("You have tried all four combinations of two switches", (fs) => combos(fs).size === 4),
    during("Flipping either switch always changes the light", (fs) => {
      const s = combos(fs);
      return s.size === 4 && s.get("00") === s.get("11") && s.get("01") === s.get("10") && s.get("00") !== s.get("01");
    }),
    calm,
  ],
  hints: [
    "A slide switch joins its middle leg to one outer leg or the other. It does not only break the circuit: it chooses between two paths.",
    "Run two wires between the switches: outer leg to outer leg, twice. The middle leg of one goes to +, and the middle leg of the other goes to the resistor and the LED.",
  ],
  start: { doc: powered(), code: "" },
  solution: (() => {
    const b = branch(1, 17, "yellow", 680);
    return {
      doc: add(powered(), [part("sw1", "switch", 4, 11, { pos: 0 }), part("sw2", "switch", 10, 11, { pos: 0 }), ...b.parts], [
        ...b.wires, wire(hole(5, 15), hole(5, 17), RED), wire(hole(4, 13), hole(10, 13), YELLOW), wire(hole(6, 14), hole(12, 14), BLUE), wire(hole(11, 15), hole(17, 15), ORANGE),
      ]),
      code: "",
    };
  })(),
  demo: (d) => {
    d.run(0.4);
    d.setProp("switch", "pos", 1, 0);
    d.run(0.4);
    d.setProp("switch", "pos", 1, 1);
    d.run(0.4);
    d.setProp("switch", "pos", 0, 0);
    d.run(0.4);
  },
  after: "This is how the lights on real stairs are wired. The light is on when both switches choose the same wire, so changing either one always makes a difference.",
};

/* ---------- Arduino ---------- */

const twice: Challenge = {
  id: "c-twice",
  title: "Twice a second",
  track: "arduino",
  difficulty: "Easy",
  summary: "Blink an LED two times every second.",
  task: "Connect an **LED** to the Arduino and make it flash **twice every second**, evenly.",
  goals: [
    during("An LED on the bench is flashing", (fs) => leds(fs[0].doc!).some((id) => flashPeriod(fs, id) !== null)),
    during("It flashes twice a second", (fs) => leds(fs[0].doc!).some((id) => Math.abs((flashPeriod(fs, id) ?? 0) - 0.5) <= 0.04)),
    calm,
  ],
  hints: [
    "One flash is a time on and a time off. For two flashes a second, how long may the two take together?",
    "Half a second together, so delay(250) after switching on and delay(250) after switching off. The LED needs a resistor of 220 Ω or more.",
  ],
  start: { doc: withUno(), code: blank("Make an LED flash twice every second.") },
  solution: (() => {
    const b = branch(1, 8, "red");
    return { doc: add(withUno(), b.parts, [...b.wires, wire(pin("uno", "d8"), hole(8, 15), ORANGE)]), code: S.twice };
  })(),
  demo: (d) => d.run(3),
  after: "On for a quarter of a second and off for a quarter: half a second a flash. The time off counts just as much as the time on.",
};

const steady: Challenge = {
  id: "c-steady",
  title: "Easy on the pin",
  track: "arduino",
  difficulty: "Easy",
  summary: "Two LEDs are asking too much of one pin. Put that right.",
  task: "These two LEDs overload **pin 13**: press Run and see. Change the circuit, the sketch or both, so that **both LEDs stay lit** with 6 mA or more through each, and **no pin carries more than 20 mA**.",
  goals: [
    during("Two LEDs are lit, with 6 mA or more through each", (fs) => {
      const f = last(fs)!;
      return leds(f.doc!).filter((id) => amps(f, id) >= 0.006 && glowing(f, id)).length >= 2;
    }),
    during("No pin has carried more than 20 mA", (fs) => {
      const from = fs[0].t;
      return last(fs)!.t - from > 0.5 && fs.every((f) => (f.amps ?? 0) <= 0.02 || f.t - from < 0.1);
    }),
    calm,
  ],
  hints: [
    "The currents of the two LEDs add up in the pin. You can make each one smaller, or share them out.",
    "With 330 Ω in each branch, every LED takes about 8 mA, so one pin can carry both. Or keep brighter LEDs and give each a pin of its own.",
  ],
  start: (() => {
    const a = branch(1, 7, "red", 100), b = branch(2, 15, "red", 100);
    return { doc: add(withUno(), [...a.parts, ...b.parts], [...a.wires, ...b.wires, wire(pin("uno", "d13"), hole(7, 15), ORANGE), wire(hole(7, 14), hole(15, 14), ORANGE)]), code: S.steady };
  })(),
  solution: (() => {
    const a = branch(1, 7, "red", 330), b = branch(2, 15, "red", 330);
    return { doc: add(withUno(), [...a.parts, ...b.parts], [...a.wires, ...b.wires, wire(pin("uno", "d13"), hole(7, 15), ORANGE), wire(hole(7, 14), hole(15, 14), ORANGE)]), code: S.steady };
  })(),
  demo: (d) => d.run(1.5),
  after: "20 mA is what a pin can carry day in, day out, and 40 mA is where it gets damaged. Always add up everything that hangs on one pin.",
};

const goodToggle = (p: Press) => {
  const rest = p.after.filter((f) => f.t - p.after[0].t >= 0.1);
  const was = anyGlow(p.before);
  const changes = spells([p.before, ...p.held, ...p.after], (f) => anyGlow(f)).length - 1;
  return rest.length > 0 && last(rest)!.t - p.after[0].t >= 0.3 && changes === 1 && rest.every((f) => anyGlow(f) !== was);
};

const toggle: Challenge = {
  id: "c-toggle",
  title: "Press on, press off",
  track: "arduino",
  difficulty: "Medium",
  summary: "One button that switches a light on, and off again.",
  task: "Make a **button** that works like a lamp's: **one press** switches the LED on and it **stays on** when you let go. The next press switches it off. Holding the button down must not make it flicker.",
  goals: [
    during("One press changes the light, and it stays that way", (fs) => presses(fs).some(goodToggle)),
    during("The next press changes it back", (fs) => {
      const two = presses(fs).slice(-2);
      return two.length === 2 && two.every(goodToggle);
    }),
    calm,
  ],
  hints: [
    "The sketch has to remember something between presses: whether the LED is on. And it has to act when the button goes down, not all the time it is down.",
    "Keep a variable wasPressed. If the button is pressed now and was not a moment ago, swap the LED with ledOn = !ledOn. Then store the new state in wasPressed.",
  ],
  start: { doc: withUno(), code: blank("One press switches the LED on, the next switches it off.") },
  solution: (() => {
    const b = branch(1, 8, "green"), k = button();
    return { doc: add(withUno(), [...b.parts, ...k.parts], [...b.wires, ...k.wires, wire(pin("uno", "d8"), hole(8, 15), ORANGE)]), code: S.toggle };
  })(),
  demo: (d) => {
    d.run(0.6);
    press(d, 3);
  },
  after: "You found the moment of change, called an edge, by comparing now with a moment ago. Almost every button on every gadget works like this.",
};

const COLORS = ["green", "yellow", "red"];
const lightState = (f: Frame) => {
  const on = COLORS.filter((c) => leds(f.doc!, c).some((id) => glowing(f, id)));
  return on.length === 1 ? on[0] : on.length ? "several" : "none";
};
/** The lights one after another, without the first, which began before the sketch settled. */
const sequence = (fs: Frame[]) => spells(fs.filter((f) => f.t - fs[0].t > 0.2), lightState, 0.06).slice(1);

const traffic: Challenge = {
  id: "c-traffic",
  title: "Traffic light",
  track: "arduino",
  difficulty: "Medium",
  summary: "Green, yellow, red, and round again.",
  task: "Build a traffic light from a **green**, a **yellow** and a **red** LED. Exactly **one is lit at a time**, in the order green, yellow, red, green. **Yellow is the shortest**. Keep a whole round under ten seconds.",
  goals: [
    during("There is a green, a yellow and a red LED", (fs) => COLORS.every((c) => leds(fs[0].doc!, c).length > 0)),
    during("Exactly one is lit at a time", (fs) => {
      const s = sequence(fs);
      return s.length >= 3 && s.every((x) => COLORS.includes(x.state));
    }),
    during("They go green, yellow, red, green", (fs) => {
      const s = sequence(fs);
      return s.length >= 4 && s.every((x, i) => i === 0 || x.state === COLORS[(COLORS.indexOf(s[i - 1].state) + 1) % 3]);
    }),
    during("Yellow is the shortest", (fs) => {
      const whole = sequence(fs).filter((x) => x.whole);
      const times = (c: string) => whole.filter((x) => x.state === c).map((x) => x.to - x.from);
      const yellow = times("yellow"), others = [...times("green"), ...times("red")];
      return yellow.length > 0 && times("green").length > 0 && times("red").length > 0 && Math.max(...yellow) < Math.min(...others) * 0.9;
    }),
    calm,
  ],
  hints: [
    "Give each LED a pin and a resistor of its own. In the sketch, each light is the same three steps: on, wait, off.",
    "Write a function: void show(int pin, int ms) switches the pin on, waits, and switches it off. The loop is then three lines, one for each colour.",
  ],
  start: { doc: withUno(), code: blank("Green, yellow, red, and round again.") },
  solution: (() => {
    const g = branch(1, 3, "green"), y = branch(2, 11, "yellow"), r = branch(3, 19, "red");
    return {
      doc: add(withUno(), [...g.parts, ...y.parts, ...r.parts], [
        ...g.wires, ...y.wires, ...r.wires, wire(pin("uno", "d8"), hole(3, 15), GREEN), wire(pin("uno", "d9"), hole(11, 15), YELLOW), wire(pin("uno", "d10"), hole(19, 15), RED),
      ]),
      code: S.traffic,
    };
  })(),
  demo: (d) => d.run(7.5),
  after: "A machine that goes through a fixed list of states, each for its own time, is called a state machine. Washing machines and lifts are bigger ones.",
};

const night: Challenge = {
  id: "c-night",
  title: "Night light",
  track: "arduino",
  difficulty: "Medium",
  summary: "On in the dark, off in the light.",
  task: "Use a **light sensor** to switch an LED **on when it gets dark** and **off when it is bright**. Run it, select the sensor and move its light level all the way both ways.",
  goals: [
    during("Lit in the dark", (fs) => {
      const dark = whileAt(fs, "ldr", "t", (t) => t <= 0.1);
      return dark.length > 0 && dark.every((f) => anyGlow(f));
    }),
    during("Off in bright light", (fs) => {
      const bright = whileAt(fs, "ldr", "t", (t) => t >= 0.9);
      return bright.length > 0 && whileAt(fs, "ldr", "t", (t) => t <= 0.1).length > 0 && bright.every((f) => !anyGlow(f, 0.05));
    }),
    calm,
  ],
  hints: [
    "The sensor's resistance falls as it gets brighter, but the Arduino measures voltage. A second resistor turns one into the other.",
    "Sensor from 5V to A0, and 10 kΩ from A0 to ground: now brighter means a higher analogRead. Switch the LED on when the number is below a limit, such as 400.",
  ],
  start: { doc: withUno(), code: blank("On in the dark, off in the light.") },
  solution: (() => {
    const b = branch(1, 15, "white", 220);
    return {
      doc: add(withUno(), [part("ldr1", "ldr", 4, 11, { t: 0.5 }), part("rd", "resistor", 5, 12, { ohms: 10000 }), ...b.parts], [
        ...b.wires, wire(hole(4, 15), hole(4, 17), RED), wire(hole(9, 15), hole(9, 18), BLACK), wire(pin("uno", "a0"), hole(5, 15), BLUE), wire(pin("uno", "d9"), hole(15, 15), ORANGE),
      ]),
      code: S.darkness,
    };
  })(),
  demo: (d) => {
    d.run(0.4);
    d.setProp("ldr", "t", 0.02);
    d.run(1);
    d.setProp("ldr", "t", 0.98);
    d.run(1);
  },
  after: "A sensor, a limit and a decision: street lights, fridges and thermostats all come down to these three.",
};

const numbers = (s = "") => s.split(/\r?\n/).slice(0, -1).flatMap((l) => /(\d+)\s*$/.exec(l)?.[1] ?? []).map(Number);

const count: Challenge = {
  id: "c-count",
  title: "Count the presses",
  track: "arduino",
  difficulty: "Medium",
  summary: "The serial monitor counts every press, once.",
  task: "Each time a **button** is pressed, print how many presses there have been on a line of its own in the serial monitor: **1**, then **2**, then **3**. One press is one number, however long it is held. Press it at least three times.",
  goals: [
    during("The button has been pressed three times", (fs) => presses(fs).length >= 3),
    during("Each press prints one number, one higher than the last", (fs) => {
      const ps = presses(fs).slice(-3);
      return ps.length === 3 && ps.every((p, i) => {
        const before = numbers(p.before.serial), after = numbers(last(p.after)!.serial);
        // The last press may have been let go only just now.
        const waited = i < 2 || last(p.after)!.t - p.after[0].t >= 0.3;
        return waited && after.length === before.length + 1 && last(after) === (last(before) ?? 0) + 1;
      });
    }),
    calm,
  ],
  hints: [
    "The loop runs thousands of times while you hold the button. Count the moment it goes down, not the time it is down.",
    "Compare the button with what it was the last time round. Only when it is pressed now and was not before: presses = presses + 1, then Serial.println(presses).",
  ],
  start: { doc: withUno(), code: blank("Print 1, 2, 3 and so on: one number for each press.") },
  solution: (() => {
    const k = button(10);
    return { doc: add(withUno(), k.parts, k.wires), code: S.count };
  })(),
  demo: (d) => {
    d.run(0.6);
    press(d, 4);
  },
  after: "Real buttons bounce: their contacts touch several times in a few milliseconds. The short delay in the model solution skips over that, so it works on a real board too.",
};

/** The last nine whole flashes that spell SOS, with the pauses between them. */
const sosFlashes = (fs: Frame[]) => {
  const s = spells(fs, (f) => anyGlow(f), 0.03);
  const ons = s.map((x, i) => ({ ...x, i })).filter((x) => x.state && x.whole);
  for (let k = ons.length - 9; k >= 0; k--) {
    const nine = ons.slice(k, k + 9);
    const len = nine.map((x) => x.to - x.from);
    const long = len.slice(3, 6), short = [...len.slice(0, 3), ...len.slice(6)];
    if (Math.min(...long) >= Math.max(...short) * 1.8) return nine.slice(1).map((x, i) => x.from - nine[i].to).concat(s[nine[8].i + 1]?.whole ? s[nine[8].i + 1].to - nine[8].to : 0);
  }
  return null;
};

const sos: Challenge = {
  id: "c-sos",
  title: "SOS",
  track: "arduino",
  difficulty: "Hard",
  summary: "Flash the best-known message in Morse code.",
  task: "Flash **SOS** with an LED: three **short** flashes, three **long** ones, three short ones. A long flash lasts at least twice as long as a short one. Leave a longer pause **between the letters** than inside them, and a longer one still **before it repeats**. Keep the message under ten seconds.",
  goals: [
    during("Three short, three long, three short flashes", (fs) => sosFlashes(fs) !== null),
    during("Longer pauses between the letters", (fs) => {
      const g = sosFlashes(fs);
      return !!g && Math.min(g[2], g[5]) > Math.max(g[0], g[1], g[3], g[4], g[6], g[7]) * 1.4;
    }),
    during("The longest pause before it repeats", (fs) => {
      const g = sosFlashes(fs);
      return !!g && g[8] > Math.max(g[2], g[5]) * 1.2;
    }),
    calm,
  ],
  hints: [
    "Choose one unit of time, such as 150 ms. In Morse code a short flash is 1 unit and a long one 3, the pause inside a letter is 1, between letters 3, and between words 7.",
    "A for loop can make three flashes: for (int i = 0; i < 3; i++). Put it in a function that takes the length of the flash, and call that for S, O and S with a longer delay after each.",
  ],
  start: { doc: withUno(), code: blank("Three short, three long, three short.") },
  solution: (() => {
    const b = branch(1, 8, "red");
    return { doc: add(withUno(), b.parts, [...b.wires, wire(pin("uno", "d8"), hole(8, 15), ORANGE)]), code: S.sos };
  })(),
  demo: (d) => d.run(6.5),
  after: "Loops, functions and one number that sets the pace: change the unit and the whole message speeds up or slows down together.",
};

const signal = (f: Frame) => anyGlow(f) || Object.values(f.parts).some((p) => p.sounding);

const parking: Challenge = {
  id: "c-parking",
  title: "Parking sensor",
  track: "arduino",
  difficulty: "Hard",
  summary: "A warning when something comes closer than 20 cm.",
  task: "Use the **ultrasonic sensor** to give a warning, with an LED or a buzzer, when something is **closer than 20 cm**, and to keep quiet when it is further away. Run it, select the sensor, and try a distance of **15 cm or less** and one of **25 to 100 cm**.",
  goals: [
    during("It warns at 15 cm or less", (fs) => {
      const near = whileAt(fs, "hcsr04", "cm", (cm) => cm <= 15, 0.8);
      return near.length > 0 && near[near.length - 1].t - near[0].t > 0.2 && near.some(signal);
    }),
    during("It is quiet from 25 to 100 cm", (fs) => {
      const far = whileAt(fs, "hcsr04", "cm", (cm) => cm >= 25 && cm <= 100, 0.8);
      return far.length > 0 && far[far.length - 1].t - far[0].t > 0.4 && !far.some(signal);
    }),
    calm,
  ],
  hints: [
    "Send a 10 microsecond pulse to TRIG, then measure how long ECHO stays HIGH with pulseIn(echoPin, HIGH). The Ultrasonic ruler example shows the measuring part.",
    "Sound needs about 58 microseconds for every centimetre, there and back. So cm = echoTime / 58, and the warning is on when cm < 20.",
  ],
  start: { doc: withUno(), code: blank("Warn when something is closer than 20 cm.") },
  solution: (() => {
    const b = branch(1, 13, "red");
    return {
      doc: add(withUno(), [part("us", "hcsr04", 3, 8, { cm: 50 }), ...b.parts], [
        ...b.wires, wire(hole(3, 5), hole(3, 1), RED), wire(hole(6, 5), hole(7, 2), BLACK), wire(hole(1, 1), hole(2, 17), RED), wire(hole(2, 2), hole(2, 18), BLACK),
        wire(pin("uno", "d9"), hole(4, 5), YELLOW), wire(pin("uno", "d10"), hole(5, 5), GREEN), wire(pin("uno", "d8"), hole(13, 15), ORANGE),
      ]),
      code: S.parking,
    };
  })(),
  demo: (d) => {
    d.run(1.6);
    d.setProp("hcsr04", "cm", 12);
    d.run(1.6);
  },
  after: "Cars do exactly this, with four or more sensors in the bumper, and beep faster as the wall gets closer. That would be a good next step.",
};

const rhythms: Challenge = {
  id: "c-rhythms",
  title: "Two rhythms",
  track: "arduino",
  difficulty: "Hard",
  summary: "Two LEDs, each blinking at its own speed.",
  task: "Make one LED flash **once a second** and another **four times a second**, both **at the same time** and neither holding up the other.",
  goals: [
    during("One LED flashes once a second", (fs) => leds(fs[0].doc!).some((id) => Math.abs((flashPeriod(fs, id, 5) ?? 0) - 1) <= 0.08)),
    during("Another flashes four times a second", (fs) => leds(fs[0].doc!).some((id) => Math.abs((flashPeriod(fs, id, 5) ?? 0) - 0.25) <= 0.03)),
    calm,
  ],
  hints: [
    "While delay() waits, nothing else can happen. millis() tells you how long the sketch has been running, without waiting.",
    "Give each LED a variable with the time of its last change. If millis() minus that time is 500 or more, swap the slow one. If it is 125 or more, swap the fast one.",
  ],
  start: { doc: withUno(), code: blank("One LED flashes once a second, the other four times a second.") },
  solution: (() => {
    const a = branch(1, 5, "red"), b = branch(2, 15, "green");
    return { doc: add(withUno(), [...a.parts, ...b.parts], [...a.wires, ...b.wires, wire(pin("uno", "d8"), hole(5, 15), ORANGE), wire(pin("uno", "d9"), hole(15, 15), GREEN)]), code: S.rhythms };
  })(),
  demo: (d) => d.run(4.5),
  after: "Doing several things at once by checking the clock is how real gadgets stay responsive. You have written your first multitasking sketch.",
};

export const CHALLENGES: Challenge[] = [gentle, twoForOne, dimmer, afterglow, helper, stairs, twice, steady, toggle, traffic, night, count, sos, parking, rhythms];
