import type { Example } from "../examples";
import type { Part, Wire } from "../model";
import { SKETCHES } from "../sketches.mjs";

const RED = "#d63a2f", BLACK = "#1d1f22", YELLOW = "#e8b10e", GREEN = "#2f9e44", BLUE = "#2f6fd6";

const hole = (x: number, y: number) => ({ part: "bb", pin: `${x}_${y}` });
const pin = (part: string, p: string) => ({ part, pin: p });
let n = 0;
const w = (a: Wire["a"], b: Wire["b"], color: string): Wire => ({ id: `ex-a${n++}`, a, b, color });
const p = (id: string, type: Part["type"], x: number, y: number, props: Part["props"] = {}, rot: Part["rot"] = 0): Part => ({ id, type, x, y, rot, props });
const board = () => p("bb", "breadboard", 0, 0);
/** Battery to the left of the board, wired to the bottom rails. */
const power = (): Wire[] => [w(pin("bat", "pos"), hole(1, 17), RED), w(pin("bat", "neg"), hole(1, 18), BLACK)];

/** Examples for the parts in this folder. */
export const ANALOG_EXAMPLES: Example[] = [
  {
    id: "zener",
    title: "Steady 5 V from a zener",
    summary: "A 9 V battery through a resistor, held near 5 V by a zener diode. Change the zener and watch the meter.",
    doc: {
      parts: [
        board(), p("bat", "battery9v", -10, 18),
        p("r1", "resistor", 5, 13, { ohms: 220 }), p("z1", "zener", 13, 14, { volts: "5.1" }, 2),
        p("m1", "meter", 36, 22, { mode: "V" }),
      ],
      wires: [
        ...power(),
        w(hole(5, 15), hole(5, 17), RED),
        w(hole(13, 15), hole(13, 18), BLACK),
        w(pin("m1", "v"), hole(9, 15), GREEN),
        w(pin("m1", "com"), hole(29, 18), BLACK),
      ],
    },
  },
  {
    id: "inductor",
    title: "Kick from a coil",
    summary: "The LED is in backwards, so the battery cannot light it. Hold the button, let go, and the coil flashes it.",
    doc: {
      parts: [
        board(), p("bat", "battery9v", -10, 18),
        p("btn", "button", 5, 8), p("r1", "resistor", 7, 13, { ohms: 100 }),
        p("l1", "inductor", 13, 12, { henries: "0.1" }), p("led1", "led", 18, 11, { color: "red" }),
        p("scope1", "scope", 36, 26, { tdiv: "0.005", v1div: "2", v2div: "2", trig: 1 }),
      ],
      wires: [
        ...power(),
        w(hole(5, 15), hole(5, 17), RED),
        w(hole(11, 14), hole(13, 14), YELLOW),
        w(hole(13, 15), hole(19, 15), YELLOW),    // cathode to the coil's + side
        w(hole(15, 14), hole(18, 14), BLACK),     // anode to its - side
        w(hole(15, 15), hole(15, 18), BLACK),
        w(pin("scope1", "ch1"), hole(19, 14), YELLOW),
        w(pin("scope1", "ch2"), hole(5, 14), BLUE),
        w(pin("scope1", "gnd"), hole(29, 18), BLACK),
      ],
    },
  },
  {
    id: "mosfet",
    title: "Motor speed with a MOSFET",
    summary: "The knob sets a PWM signal, and a MOSFET passes it on to a motor with its own batteries.",
    sketch: SKETCHES.mosfet,
    doc: {
      parts: [
        board(), p("uno", "uno", -33, 0, { power: "usb" }), p("bat", "batteryAA4", 48, 46), p("mot", "motor", 38, 14),
        p("pot1", "pot", 21, 7, { ohms: 10000, t: 0.4 }),
        p("q1", "nmos", 14, 13), p("rg", "resistor", 10, 12, { ohms: 220 }), p("rpd", "resistor", 14, 15, { ohms: 10000 }),
        p("d1", "diode", 15, 11),
      ],
      wires: [
        w(pin("uno", "gnd2"), hole(1, 18), BLACK),
        w(pin("uno", "5v"), hole(1, 1), RED), w(pin("uno", "gnd1"), hole(1, 2), BLACK),
        w(hole(21, 5), hole(21, 1), RED), w(hole(23, 5), hole(23, 2), BLACK), w(pin("uno", "a0"), hole(22, 8), BLUE),
        w(pin("uno", "d9"), hole(10, 14), YELLOW),
        w(hole(16, 14), hole(16, 18), BLACK), w(hole(18, 14), hole(17, 18), BLACK),
        w(pin("bat", "pos"), hole(29, 17), RED), w(pin("bat", "neg"), hole(29, 18), BLACK),
        w(hole(19, 13), hole(19, 17), RED), w(pin("mot", "pos"), hole(19, 14), RED), w(pin("mot", "neg"), hole(15, 14), GREEN),
      ],
    },
  },
  {
    id: "regulator",
    title: "5 V from a 9 V battery",
    summary: "A 7805 gives a steady 5 V. Select it to see the heat it makes of the rest.",
    doc: {
      parts: [
        board(), p("bat", "battery9v", -10, 18),
        p("c1", "capacitor", 4, 13, { farads: 1e-5 }), p("u1", "regulator", 9, 13, { sink: "no" }), p("c2", "capacitor", 15, 13, { farads: 1e-5 }),
        p("r1", "resistor", 15, 12, { ohms: 220 }), p("led1", "led", 19, 11, { color: "green" }),
        p("m1", "meter", 36, 22, { mode: "V" }),
      ],
      wires: [
        ...power(),
        w(hole(4, 15), hole(4, 17), RED), w(hole(5, 15), hole(5, 18), BLACK),
        w(hole(9, 15), hole(9, 17), RED), w(hole(10, 15), hole(10, 18), BLACK),
        w(hole(11, 14), hole(15, 14), YELLOW), w(hole(16, 15), hole(16, 18), BLACK),
        w(hole(20, 15), hole(20, 18), BLACK),
        w(pin("m1", "v"), hole(15, 15), GREEN), w(pin("m1", "com"), hole(29, 18), BLACK),
      ],
    },
  },
  {
    id: "opamp",
    title: "Light switch with an op-amp",
    summary: "The op-amp compares a light sensor with a knob, and lights the LED when it gets darker than you set.",
    doc: {
      parts: [
        board(), p("bat", "batteryAA4", -16, 18), p("u1", "opamp", 10, 11),
        p("r1", "resistor", 6, 13, { ohms: 330 }), p("led1", "led", 6, 12, { color: "white" }),
        p("ldr1", "ldr", 17, 12, { t: 0.3 }), p("r2", "resistor", 18, 13, { ohms: 10000 }),
        p("pot1", "pot", 25, 12, { ohms: 10000, t: 0.5 }),
      ],
      wires: [
        ...power(),
        w(hole(2, 17), hole(2, 1), RED), w(hole(3, 18), hole(3, 2), BLACK), // both supplies to the top rails too
        w(hole(10, 5), hole(10, 1), RED), w(hole(13, 15), hole(13, 18), BLACK),
        w(hole(11, 7), hole(12, 7), GREEN), w(hole(13, 5), hole(13, 2), BLACK), // the spare amplifier, kept quiet
        w(hole(7, 15), hole(7, 18), BLACK),
        w(hole(17, 15), hole(17, 17), RED), w(hole(22, 15), hole(22, 18), BLACK),
        w(hole(11, 14), hole(18, 14), BLUE),
        w(hole(25, 15), hole(25, 17), RED), w(hole(27, 15), hole(27, 18), BLACK),
        w(hole(12, 15), hole(26, 15), YELLOW),
      ],
    },
  },
  {
    id: "ne555",
    title: "Blinker with a 555 timer",
    summary: "No code: two resistors and a capacitor set the pace, about once a second. Try other values.",
    doc: {
      parts: [
        board(), p("bat", "battery9v", -10, 18), p("u1", "ne555", 13, 11),
        p("r1", "resistor", 10, 6, { ohms: 10000 }), p("r2", "resistor", 14, 7, { ohms: 68000 }),
        p("c1", "capacitor", 8, 13, { farads: 1e-5 }),
        p("r3", "resistor", 15, 15, { ohms: 470 }), p("led1", "led", 19, 14, { color: "red" }),
      ],
      wires: [
        ...power(),
        w(hole(2, 17), hole(2, 1), RED),
        w(hole(13, 5), hole(13, 1), RED), w(hole(10, 5), hole(10, 1), RED),
        w(hole(13, 14), hole(13, 18), BLACK), w(hole(16, 14), hole(16, 17), RED),
        w(hole(18, 6), hole(15, 6), GREEN),     // R2 to THR
        w(hole(15, 5), hole(14, 12), GREEN),    // THR to TRIG
        w(hole(8, 14), hole(14, 14), YELLOW), w(hole(9, 15), hole(9, 18), BLACK), // the capacitor
        w(hole(20, 15), hole(20, 18), BLACK),
      ],
    },
  },
  {
    id: "logic",
    title: "Two buttons and a logic gate",
    summary: "An XOR gate lights the LED when exactly one button is held. Select the chip to try AND, OR and NAND.",
    doc: {
      parts: [
        board(), p("bat", "batteryAA4", -16, 18), p("u1", "logic", 8, 11, { fn: "xor" }),
        p("r1", "resistor", 6, 13, { ohms: 470 }), p("led1", "led", 4, 12, { color: "yellow" }),
        p("btn1", "button", 17, 8), p("btn2", "button", 22, 8),
        p("r2", "resistor", 19, 12, { ohms: 10000 }), p("r3", "resistor", 24, 13, { ohms: 10000 }),
      ],
      wires: [
        ...power(),
        w(hole(29, 17), hole(29, 1), RED), w(hole(27, 18), hole(27, 2), BLACK), // both supplies to the top rails too
        w(hole(8, 5), hole(8, 1), RED), w(hole(14, 15), hole(14, 18), BLACK),
        w(hole(6, 14), hole(4, 14), YELLOW), w(hole(5, 15), hole(5, 18), BLACK),
        w(hole(17, 15), hole(17, 17), RED), w(hole(22, 15), hole(22, 17), RED),
        w(hole(23, 15), hole(23, 18), BLACK), w(hole(28, 15), hole(28, 18), BLACK),
        w(hole(8, 14), hole(19, 14), GREEN), w(hole(9, 15), hole(24, 15), BLUE),
        // The inputs of the three spare gates, tied to ground.
        w(hole(11, 13), hole(11, 18), BLACK), w(hole(12, 13), hole(13, 18), BLACK),
        w(hole(9, 6), hole(9, 2), BLACK), w(hole(10, 6), hole(10, 2), BLACK),
        w(hole(12, 6), hole(11, 2), BLACK), w(hole(13, 6), hole(13, 2), BLACK),
      ],
    },
  },
];
