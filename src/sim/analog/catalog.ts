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
  {
    type: "inductor",
    name: "Inductor",
    category: "Basics",
    blurb: "A coil: resists changes in current",
    pins: [
      { id: "a", x: 0, y: 0, label: "Lead 1" },
      { id: "b", x: 2, y: 0, label: "Lead 2" },
    ],
    box: { x: -1.1, y: -5, w: 4.2, h: 5.4 },
    defaults: { henries: "0.1" },
    props: [{ key: "henries", label: "Inductance", kind: "choice", options: [{ value: "0.0001", label: "100 µH" }, { value: "0.001", label: "1 mH" }, { value: "0.01", label: "10 mH" }, { value: "0.1", label: "100 mH" }] }],
    learn: {
      what: "A coil of wire around a magnetic core. Current in it cannot change suddenly: it builds up over L ÷ R seconds, and when you break the circuit the coil pushes on, making whatever voltage it takes to keep the current flowing.",
      wiring: "It works either way round. Put a resistor in series to set the final current. If something switches it off, give the current a way to carry on, such as a diode across the coil.",
      limits: "A choke this size carries about 1.5 A at 100 µH, down to 60 mA at 100 mH, whose thin wire has 90 Ω of its own. Time moves here in steps of 0.2 ms, so faster changes, and ringing with small capacitors, are smoothed away. The loss of inductance above the rated current is warned about but not simulated.",
    },
  },
  {
    type: "nmos",
    name: "N-channel MOSFET",
    category: "Basics",
    blurb: "IRLZ44N, a voltage-controlled switch",
    pins: [
      { id: "g", x: 0, y: 0, label: "Gate" },
      { id: "d", x: 1, y: 0, label: "Drain" },
      { id: "s", x: 2, y: 0, label: "Source" },
    ],
    box: { x: -1.2, y: -8, w: 4.4, h: 8.4 },
    defaults: {},
    props: [],
    learn: {
      what: "A switch for big loads that is opened by voltage, not current. With 5 V on its gate it joins drain to source with only about 0.025 Ω, so an Uno pin can run a motor, a pump or a long light strip through it.",
      wiring: "With the writing toward you the legs are gate, drain, source. The load goes between the positive supply and the drain; the source goes to ground, which must be shared with the Arduino. Drive the gate through about 220 Ω, and add 10 kΩ from gate to source so that it stays off while nothing drives it. Put a diode across motors and coils, stripe toward positive.",
      limits: "Up to 55 V, and 16 V between gate and source. It carries 47 A on a heatsink, but standing free it can only shed about 2 W. \"Logic-level\" matters: the similar IRFZ44N is not fully on at 5 V. The time and charge it takes to switch, well under a millionth of a second, are too quick to simulate here.",
    },
  },
  {
    type: "regulator",
    name: "5 V regulator",
    category: "Power",
    blurb: "7805, makes 5 V from 7 to 35 V",
    pins: [
      { id: "in", x: 0, y: 0, label: "Input (7 to 35 V)" },
      { id: "gnd", x: 1, y: 0, label: "Ground" },
      { id: "out", x: 2, y: 0, label: "Output (5 V)" },
    ],
    box: { x: -1.2, y: -8, w: 4.4, h: 8.4 },
    defaults: { sink: "no" },
    props: [{ key: "sink", label: "Heatsink", kind: "choice", options: [{ value: "no", label: "None" }, { value: "yes", label: "Small clip-on" }] }],
    learn: {
      what: "It takes a higher, changing voltage and gives a steady 5 V. It does so by turning the difference into heat: from 9 V at 0.5 A it wastes (9 − 5) × 0.5 = 2 W.",
      wiring: "With the writing toward you the legs are input, ground, output. Feed the input from 7 V or more. Put a capacitor between input and ground and another between output and ground, close to the legs.",
      limits: "The input must stay about 2 V above the output, and never above 35 V. It gives up to 1.5 A if kept cool; standing free it can shed about 2 W. It limits its own current, and switches off at 150 °C. A real one may oscillate without its capacitors, which this simulator does not show.",
    },
  },
  {
    type: "opamp",
    name: "Op-amp",
    category: "Basics",
    blurb: "MCP6002, two amplifiers in one chip",
    pins: [
      { id: "outa", x: 0, y: 0, label: "OUT A" },
      { id: "inan", x: 1, y: 0, label: "IN A−" },
      { id: "inap", x: 2, y: 0, label: "IN A+" },
      { id: "vss", x: 3, y: 0, label: "VSS (ground)" },
      { id: "vdd", x: 0, y: -3, label: "VDD (1.8 to 6 V)" },
      { id: "outb", x: 1, y: -3, label: "OUT B" },
      { id: "inbn", x: 2, y: -3, label: "IN B−" },
      { id: "inbp", x: 3, y: -3, label: "IN B+" },
    ],
    box: { x: -0.7, y: -3.5, w: 4.4, h: 4 },
    defaults: {},
    props: [],
    learn: {
      what: "It compares its two inputs and pushes its output up if IN+ is higher, down if IN− is higher, with enormous gain. Alone it is a comparator: fully high or fully low. Feed the output back to IN− and it settles where both inputs are equal, which makes exact amplifiers.",
      wiring: "Place it across the centre gap, notch to the left. VDD to 5 V and VSS to ground. Follower: join OUT to IN−, signal to IN+; the output copies the signal and can drive more. Amplifier: a resistor from OUT to IN− and one from IN− to ground multiply the signal by 1 + the first ÷ the second. Of an amplifier you do not use, join OUT to IN− and IN+ to ground.",
      limits: "The supply is 1.8 to 6 V; a 9 V battery destroys it. The outputs reach both rails but give only about 20 mA. Its speed (1 MHz gain-bandwidth) is simulated in steps of 0.2 ms, so signals above about 1 kHz look jagged. Its input error of up to 4.5 mV and electrical noise are left out.",
    },
  },
];
