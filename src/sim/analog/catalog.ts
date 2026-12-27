import type { PartDef } from "../catalog";

/** Catalog entries for the parts in this folder. */
export const ANALOG_DEFS: PartDef[] = [
  {
    type: "zener",
    name: "Zener diode",
    category: "Basics",
    blurb: "Holds a fixed voltage",
    pins: [
      { id: "anode", x: 0, y: 0, label: "Anode" },
      { id: "cathode", x: 4, y: 0, label: "Cathode (stripe)" },
    ],
    box: { x: -0.4, y: -0.7, w: 4.8, h: 1.4 },
    defaults: { volts: "5.1" },
    props: [{ key: "volts", label: "Zener voltage", kind: "choice", options: [{ value: "3.3", label: "3.3 V" }, { value: "5.1", label: "5.1 V" }, { value: "9.1", label: "9.1 V" }] }],
    learn: {
      what: "Forwards it is an ordinary diode. Backwards it blocks until its zener voltage is reached, then lets through just enough current to stay there. That makes a simple steady voltage out of a higher, changing one.",
      wiring: "Use it backwards: the striped end toward positive, the other end to ground. Always put a resistor between the supply and the zener. The voltage across the zener is the output; take only a few milliamps from it.",
      limits: "Rated 1 W (1N4728A, 1N4733A and 1N4739A). It needs a few milliamps to hold its voltage, and the 3.3 V type is noticeably softer than the others. A burnt one here stops conducting; a real one often fails as a short circuit. Drift with temperature is not simulated.",
    },
  },
];
