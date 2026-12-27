import type { Example } from "../examples";
import type { Part, Wire } from "../model";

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
        p("l1", "inductor", 13, 12, { henries: "0.1" }), p("led1", "led", 16, 11, { color: "red" }),
        p("scope1", "scope", 36, 26, { tdiv: "0.005", v1div: "2", v2div: "2", trig: 1 }),
      ],
      wires: [
        ...power(),
        w(hole(5, 15), hole(5, 17), RED),
        w(hole(11, 14), hole(13, 14), YELLOW),
        w(hole(13, 15), hole(17, 15), YELLOW),    // cathode to the coil's + side
        w(hole(15, 14), hole(16, 14), BLACK),     // anode to its - side
        w(hole(15, 15), hole(15, 18), BLACK),
        w(pin("scope1", "ch1"), hole(17, 14), YELLOW),
        w(pin("scope1", "ch2"), hole(5, 14), BLUE),
        w(pin("scope1", "gnd"), hole(29, 18), BLACK),
      ],
    },
  },
];
