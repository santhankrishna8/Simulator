import { ANALOG_DEFS } from "./analog/catalog";

/**
 * Parts catalog. All geometry is in grid units, where 1 unit = 0.1 inch
 * (2.54 mm), the pitch of a breadboard. Parts are drawn to that scale.
 */

export type PartType =
  | "breadboard"
  | "uno"
  | "npn"
  | "rgbled"
  | "sevenseg"
  | "relay"
  | "servo"
  | "hcsr04"
  | "tmp36"
  | "lcd1602"
  | "scope"
  | "oled"
  | "keypad"
  | "dht11"
  | "neopixel"
  | "shiftreg"
  | "rtc"
  | "battery9v"
  | "batteryAA2"
  | "batteryAA4"
  | "coincell"
  | "resistor"
  | "led"
  | "diode"
  | "capacitor"
  | "button"
  | "switch"
  | "pot"
  | "ldr"
  | "buzzer"
  | "motor"
  | "meter"
  | "stepper"
  | "l293d"
  | "matrix8x8"
  | "bargraph"
  | "joystick"
  | "rotary"
  | "pir"
  | "mpu6050"
  | "soil"
  | "zener"
  | "inductor"
  | "nmos"
  | "regulator"
  | "opamp"
  | "ne555"
  | "logic";

export interface PinDef {
  id: string;
  x: number;
  y: number;
  label: string;
}

export interface PropDef {
  key: string;
  label: string;
  kind: "ohms" | "farads" | "choice" | "range";
  /** Range props default to 0..1; give these to use real units instead. */
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  options?: { value: string; label: string }[];
  /** Range props are 0..1 and can be changed while the simulation runs. */
  live?: boolean;
  lowLabel?: string;
  highLabel?: string;
}

export interface Learn {
  what: string;
  wiring: string;
  limits: string;
}

export interface PartDef {
  type: PartType;
  name: string;
  category: "Boards" | "Power" | "Basics" | "Input" | "Output" | "Instruments";
  /** One-line description for the parts drawer. */
  blurb: string;
  pins: PinDef[];
  /** Bounding box in local grid units, used for selection and thumbnails. */
  box: { x: number; y: number; w: number; h: number };
  defaults: Record<string, number | string>;
  props: PropDef[];
  learn: Learn;
}

/* ---------- Breadboard geometry (half-size, 400 tie points) ---------- */

export const BB_COLS = 30;
export const BB_W = BB_COLS + 1;
export const BB_H = 19;
const RAIL_ROWS: Record<number, string> = { 1: "tp", 2: "tn", 17: "bp", 18: "bn" };
export const ROW_LETTERS: Record<number, string> = {
  4: "a", 5: "b", 6: "c", 7: "d", 8: "e",
  11: "f", 12: "g", 13: "h", 14: "i", 15: "j",
};

export interface Hole extends PinDef {
  /** Holes sharing a strip id are joined by a metal clip inside the board. */
  strip: string;
}

function buildHoles(): Hole[] {
  const holes: Hole[] = [];
  for (let x = 1; x <= BB_COLS; x++) {
    for (const y of [1, 2, 17, 18]) {
      if ((x - 1) % 6 === 5) continue; // rails come in groups of five
      const strip = RAIL_ROWS[y];
      const sign = strip.endsWith("p") ? "+" : "−";
      holes.push({ id: `${x}_${y}`, x, y, strip, label: `${sign} rail` });
    }
    for (let y = 4; y <= 8; y++) holes.push({ id: `${x}_${y}`, x, y, strip: `u${x}`, label: `${ROW_LETTERS[y]}${x}` });
    for (let y = 11; y <= 15; y++) holes.push({ id: `${x}_${y}`, x, y, strip: `l${x}`, label: `${ROW_LETTERS[y]}${x}` });
  }
  return holes;
}

export const HOLES: Hole[] = buildHoles();
export const HOLE_BY_ID = new Map(HOLES.map((h) => [h.id, h]));

/* ---------- LED colours ---------- */

export interface LedSpec {
  label: string;
  /** Forward voltage at 20 mA. */
  vf: number;
  lit: string;
  body: string;
}

export const LED_COLORS: Record<string, LedSpec> = {
  red: { label: "Red", vf: 1.9, lit: "#ff3b30", body: "#c8242b" },
  yellow: { label: "Yellow", vf: 2.05, lit: "#ffd21f", body: "#d9a400" },
  green: { label: "Green", vf: 2.15, lit: "#34e06b", body: "#1f9a48" },
  blue: { label: "Blue", vf: 3.0, lit: "#3d8bff", body: "#1f58c9" },
  white: { label: "White", vf: 3.1, lit: "#f4f8ff", body: "#d5dbe2" },
};

/* ---------- Battery specs ---------- */

export interface BatterySpec {
  volts: number;
  /** Internal resistance in ohms; this is why voltage sags under load. */
  rint: number;
  capacityMah: number;
  /** Above this current we call it a short circuit. */
  shortAmps: number;
}

export const BATTERIES: Record<string, BatterySpec> = {
  battery9v: { volts: 9, rint: 1.7, capacityMah: 550, shortAmps: 1 },
  batteryAA2: { volts: 3, rint: 0.3, capacityMah: 2500, shortAmps: 2 },
  batteryAA4: { volts: 6, rint: 0.6, capacityMah: 2500, shortAmps: 2 },
  coincell: { volts: 3, rint: 40, capacityMah: 225, shortAmps: 0.06 },
};


/* ---------- Arduino Uno geometry ---------- */

/** Pin sockets of the Uno, in grid units from the board's top-left corner (USB end on the left). */
function unoPins(): PinDef[] {
  const pins: PinDef[] = [];
  const add = (id: string, x: number, y: number, label: string) => pins.push({ id, x, y, label });
  add("scl", 7, 1, "SCL (A5)");
  add("sda", 8, 1, "SDA (A4)");
  add("aref", 9, 1, "AREF");
  add("gnd1", 10, 1, "GND");
  const dLabels = ["D0 (RX)", "D1 (TX)", "D2 (INT0)", "D3 (PWM)", "D4", "D5 (PWM)", "D6 (PWM)", "D7", "D8", "D9 (PWM)", "D10 (PWM, SS)", "D11 (PWM, MOSI)", "D12 (MISO)", "D13 (SCK, L LED)"];
  for (let i = 0; i < 14; i++) add(`d${i}`, i < 8 ? 25 - i : 24 - i, 1, dLabels[i]);
  add("ioref", 10, 20, "IOREF");
  add("reset", 11, 20, "RESET");
  add("3v3", 12, 20, "3.3V");
  add("5v", 13, 20, "5V");
  add("gnd2", 14, 20, "GND");
  add("gnd3", 15, 20, "GND");
  add("vin", 16, 20, "VIN");
  for (let i = 0; i < 6; i++) add(`a${i}`, 18 + i, 20, `A${i}${i === 4 ? " (SDA)" : i === 5 ? " (SCL)" : ""}`);
  return pins;
}


const LCD_PIN_NAMES = ["vss", "vdd", "v0", "rs", "rw", "e", "d0", "d1", "d2", "d3", "d4", "d5", "d6", "d7", "a", "k"];
const LCD_PIN_LABELS = ["VSS (GND)", "VDD (5 V)", "V0 (contrast)", "RS (register select)", "RW (read/write)", "E (enable)", "D0", "D1", "D2", "D3", "D4", "D5", "D6", "D7", "A (backlight +)", "K (backlight −)"];

/* ---------- Catalog ---------- */

const defs: PartDef[] = [
  {
    type: "breadboard",
    name: "Breadboard",
    category: "Boards",
    blurb: "Half-size, 400 tie points",
    pins: HOLES,
    box: { x: 0, y: 0, w: BB_W, h: BB_H },
    defaults: {},
    props: [],
    learn: {
      what: "A breadboard lets you build circuits without soldering. Metal clips under the holes join them in groups.",
      wiring:
        "Each numbered column of five holes (a to e, and f to j) is one connection. The gap in the middle separates the two halves. The long rails marked + and − run the full length and carry power.",
      limits: "Each hole takes one lead. Clips are rated for about 1 A.",
    },
  },
  {
    type: "uno",
    name: "Arduino Uno",
    category: "Boards",
    blurb: "ATmega328P, runs your sketch",
    pins: unoPins(),
    box: { x: -2.4, y: 0, w: 29.4, h: 21 },
    defaults: { power: "usb" },
    props: [
      {
        key: "power",
        label: "Powered from",
        kind: "choice",
        options: [
          { value: "usb", label: "USB cable" },
          { value: "ext", label: "VIN or 5V pin" },
        ],
      },
    ],
    learn: {
      what: "The Uno is a small computer on a board. Its ATmega328P chip runs the sketch you upload, reading inputs and switching outputs at 16 million steps a second.",
      wiring:
        "The 14 digital pins (D0 to D13) can each be an input or an output. A0 to A5 read voltages from 0 to 5 V as numbers 0 to 1023, and can also be used as digital pins. Connect GND to your circuit's ground, or nothing works.",
      limits:
        "Each pin can supply 20 mA comfortably and 40 mA at the absolute most. The 5V pin shares the USB cable's 500 mA. With external power, feed 7 to 12 V into VIN, or exactly 5 V into the 5V pin.",
    },
  },
  {
    type: "npn",
    name: "NPN transistor",
    category: "Basics",
    blurb: "2N2222A, a current-controlled switch",
    pins: [
      { id: "e", x: 0, y: 0, label: "Emitter" },
      { id: "b", x: 1, y: 0, label: "Base" },
      { id: "c", x: 2, y: 0, label: "Collector" },
    ],
    box: { x: -1, y: -3.4, w: 4, h: 3.8 },
    defaults: {},
    props: [],
    learn: {
      what: "A small current into the base lets a much larger current flow from the collector to the emitter. Used hard, it is a switch: a pin that can only give 20 mA can control a motor or a relay.",
      wiring: "With the flat side facing you the legs are emitter, base, collector. Send the load's current in at the collector and out of the emitter to ground. Put a resistor (about 1 kΩ) between the controlling pin and the base.",
      limits: "Up to 800 mA and 40 V, and about 0.6 W of heat. It switches on once the base reaches about 0.7 V above the emitter. Switching a relay or motor coil off creates a voltage spike, so put a diode across the coil.",
    },
  },
  {
    type: "rgbled",
    name: "RGB LED",
    category: "Output",
    blurb: "Common cathode, red + green + blue",
    pins: [
      { id: "r", x: 0, y: 0, label: "Red anode" },
      { id: "k", x: 1, y: 0, label: "Common cathode (longest leg)" },
      { id: "g", x: 2, y: 0, label: "Green anode" },
      { id: "b", x: 3, y: 0, label: "Blue anode" },
    ],
    box: { x: -1, y: -4.6, w: 5, h: 5.2 },
    defaults: {},
    props: [],
    learn: {
      what: "Three LEDs in one package that share a cathode. Mixing red, green and blue light at different brightnesses makes any colour.",
      wiring: "The longest leg is the shared cathode: connect it to ground. Each of the other three legs needs its own resistor to its own pin. Use analogWrite on three PWM pins to mix colours.",
      limits: "Red needs about 2 V, but green and blue need about 3 V, so with the same resistor they glow differently. About 20 mA per colour.",
    },
  },
  {
    type: "sevenseg",
    name: "7-segment display",
    category: "Output",
    blurb: "One digit, common cathode",
    pins: [
      { id: "e", x: 0, y: 0, label: "Segment E" },
      { id: "d", x: 1, y: 0, label: "Segment D" },
      { id: "com1", x: 2, y: 0, label: "Common (−)" },
      { id: "c", x: 3, y: 0, label: "Segment C" },
      { id: "dp", x: 4, y: 0, label: "Decimal point" },
      { id: "g", x: 0, y: -6, label: "Segment G" },
      { id: "f", x: 1, y: -6, label: "Segment F" },
      { id: "com2", x: 2, y: -6, label: "Common (−)" },
      { id: "a", x: 3, y: -6, label: "Segment A" },
      { id: "b", x: 4, y: -6, label: "Segment B" },
    ],
    box: { x: -1.4, y: -7.2, w: 7.2, h: 8 },
    defaults: {},
    props: [],
    learn: {
      what: "Eight LEDs (seven bars and a dot) in one package. Light the right bars to show a digit.",
      wiring: "Either centre pin is the shared cathode: connect it to ground. Each segment needs its own resistor (220 Ω to 330 Ω) to its own pin. Place it across the centre gap of the breadboard.",
      limits: "Each segment is an LED: about 2 V and 10 to 20 mA. Eight segments lit at once can add up to more than an Uno should supply, so use resistors of 330 Ω or more.",
    },
  },
  {
    type: "relay",
    name: "Relay",
    category: "Output",
    blurb: "5 V coil, switches a separate circuit",
    pins: [
      { id: "coila", x: 0, y: 0, label: "Coil" },
      { id: "coilb", x: 2, y: 0, label: "Coil" },
      { id: "com", x: 5, y: 0, label: "Common" },
      { id: "nc", x: 7, y: 0, label: "Normally closed" },
      { id: "no", x: 9, y: 0, label: "Normally open" },
    ],
    box: { x: -1, y: -6.8, w: 12, h: 7.2 },
    defaults: {},
    props: [],
    learn: {
      what: "An electromagnet that moves a switch. The coil circuit and the contact circuit are separate, so a small signal can switch a big or high-voltage load safely.",
      wiring: "Drive the coil through a transistor, as a microcontroller pin cannot supply 70 mA. Put a diode across the coil, stripe toward the positive side. The contacts: common joins normally open when the coil is on, and normally closed when it is off.",
      limits: "The coil is 70 Ω and needs 5 V (about 70 mA). It pulls in above about 3.7 V. When the coil switches off it produces a large voltage spike that destroys an unprotected transistor.",
    },
  },
  {
    type: "servo",
    name: "Servo motor",
    category: "Output",
    blurb: "SG90, turns to an angle",
    pins: [
      { id: "gnd", x: 0, y: 0, label: "GND (brown)" },
      { id: "vcc", x: 1, y: 0, label: "V+ (red)" },
      { id: "sig", x: 2, y: 0, label: "Signal (orange)" },
    ],
    box: { x: -9, y: -17, w: 21, h: 17.6 },
    defaults: {},
    props: [],
    learn: {
      what: "A small motor with gears and a position sensor inside. You tell it an angle by sending a pulse every 20 ms: 0.5 ms means 0°, 1.5 ms means 90° and 2.4 ms means 180°.",
      wiring: "Brown to GND, red to 5 V, orange to a digital pin. In a sketch, #include <Servo.h>, attach it to the pin, then call write(angle).",
      limits: "Needs 4 to 6 V. It draws about 10 mA when holding and 200 mA or more when moving, so power bigger servos from their own supply, sharing only the ground.",
    },
  },
  {
    type: "hcsr04",
    name: "Ultrasonic sensor",
    category: "Input",
    blurb: "HC-SR04, measures distance",
    pins: [
      { id: "vcc", x: 0, y: 0, label: "VCC (5 V)" },
      { id: "trig", x: 1, y: 0, label: "TRIG" },
      { id: "echo", x: 2, y: 0, label: "ECHO" },
      { id: "gnd", x: 3, y: 0, label: "GND" },
    ],
    box: { x: -7.2, y: -9, w: 18, h: 9.6 },
    defaults: { cm: 100 },
    props: [{ key: "cm", label: "Object distance", kind: "range", min: 2, max: 400, step: 1, unit: "cm", live: true, lowLabel: "2 cm", highLabel: "4 m (nothing in range)" }],
    learn: {
      what: "It sends a burst of ultrasound and times the echo, like a bat. Distance is the echo time times the speed of sound (343 m/s), divided by two for the round trip.",
      wiring: "Send a 10 µs HIGH pulse to TRIG. ECHO then goes HIGH for as long as the sound took. In a sketch, pulseIn(echoPin, HIGH) measures it, and distance in cm is that time in µs divided by 58.",
      limits: "Works from 2 cm to 4 m, and needs a clean 5 V supply. Measure no more than every 60 ms, so one echo cannot be mistaken for the next.",
    },
  },
  {
    type: "tmp36",
    name: "Temperature sensor",
    category: "Input",
    blurb: "TMP36, 10 mV per °C",
    pins: [
      { id: "vcc", x: 0, y: 0, label: "+Vs (2.7 to 5.5 V)" },
      { id: "vout", x: 1, y: 0, label: "Vout" },
      { id: "gnd", x: 2, y: 0, label: "GND" },
    ],
    box: { x: -1, y: -3.4, w: 4, h: 3.8 },
    defaults: { celsius: 22 },
    props: [{ key: "celsius", label: "Temperature", kind: "range", min: -40, max: 125, step: 1, unit: "°C", live: true, lowLabel: "−40 °C", highLabel: "125 °C" }],
    learn: {
      what: "A chip that turns temperature into a voltage. Its output is 0.5 V plus 10 mV for every degree Celsius, so 25 °C gives 0.75 V and 100 °C gives 1.5 V.",
      wiring: "With the flat face toward you the legs are +Vs, Vout, GND. Connect +Vs to 5V, GND to GND and Vout to an analog pin such as A0. In a sketch, volts = analogRead(A0) * 5.0 / 1023, and °C = (volts − 0.5) * 100.",
      limits: "Measures −40 to 125 °C. It needs a supply of 2.7 to 5.5 V between +Vs and GND and draws only about 50 µA; with less than that the output does not drive at all. Wiring it backwards makes it hot very quickly.",
    },
  },
  {
    type: "lcd1602",
    name: "16×2 LCD",
    category: "Output",
    blurb: "Character display, 2 lines of 16",
    pins: LCD_PIN_NAMES.map((id, x) => ({ id, x, y: 0, label: LCD_PIN_LABELS[x] })),
    box: { x: -2.6, y: -0.8, w: 36, h: 16 },
    defaults: {},
    props: [],
    learn: {
      what: "A display with its own controller chip (the HD44780). You send it characters and commands over a few data lines, and it draws them. Each character is a 5×8 grid of dots.",
      wiring: "VSS to GND, VDD to 5 V, K to GND, A to 5 V through a 220 Ω resistor for the backlight. V0 sets contrast: a potentiometer between 5 V and GND with its middle pin to V0, turned until the text is clear. RW to GND. RS, E and D4 to D7 to digital pins, and in a sketch, LiquidCrystal lcd(rs, e, d4, d5, d6, d7).",
      limits: "The text is invisible if V0 is too high, and this simulator shows solid blocks if V0 is at or near 0 V (some real modules are still readable there, but many are not). The controller must be initialised by lcd.begin(16, 2) before it shows anything.",
    },
  },
  {
    type: "scope",
    name: "Oscilloscope",
    category: "Instruments",
    blurb: "Draws voltage against time",
    pins: [
      { id: "ch1", x: 0, y: 0, label: "CH1 probe (yellow)" },
      { id: "ch2", x: 1, y: 0, label: "CH2 probe (cyan)" },
      { id: "gnd", x: 2, y: 0, label: "Ground clip" },
    ],
    box: { x: -2, y: -25.4, w: 26.4, h: 25.9 },
    defaults: { tdiv: "0.002", v1div: "1", v2div: "1", trig: 2.5 },
    props: [
      {
        key: "tdiv",
        label: "Time per division",
        kind: "choice",
        options: [
          { value: "0.0001", label: "0.1 ms" },
          { value: "0.0002", label: "0.2 ms" },
          { value: "0.0005", label: "0.5 ms" },
          { value: "0.001", label: "1 ms" },
          { value: "0.002", label: "2 ms" },
          { value: "0.005", label: "5 ms" },
          { value: "0.01", label: "10 ms" },
          { value: "0.02", label: "20 ms" },
          { value: "0.05", label: "50 ms" },
          { value: "0.1", label: "100 ms" },
          { value: "0.2", label: "200 ms" },
        ],
      },
      { key: "v1div", label: "CH1 volts per division", kind: "choice", options: [{ value: "0.5", label: "0.5 V" }, { value: "1", label: "1 V" }, { value: "2", label: "2 V" }, { value: "5", label: "5 V" }] },
      { key: "v2div", label: "CH2 volts per division", kind: "choice", options: [{ value: "0.5", label: "0.5 V" }, { value: "1", label: "1 V" }, { value: "2", label: "2 V" }, { value: "5", label: "5 V" }] },
      { key: "trig", label: "Trigger level (CH1, rising edge)", kind: "range", min: 0, max: 5, step: 0.1, unit: "V", live: true, lowLabel: "0 V", highLabel: "5 V" },
    ],
    learn: {
      what: "A scope draws how a voltage changes over time. A multimeter gives one number; a scope shows the whole shape, so you can see a PWM square wave, a capacitor charging or a button bouncing.",
      wiring: "Touch a probe to the node you want to see, and clip the ground clip to GND. The screen is 10 divisions wide and 8 tall: pick the time per division so a few cycles fit, and volts per division so the wave fills the screen.",
      limits: "It samples every 0.1 ms (10 kHz), so it shows signals up to a few kilohertz. The trigger holds a repeating wave still by starting each sweep when CH1 rises through the trigger level.",
    },
  },
  {
    type: "oled",
    name: "OLED display",
    category: "Output",
    blurb: "128×64 pixels, I²C (SSD1306)",
    pins: [
      { id: "gnd", x: 0, y: 0, label: "GND" },
      { id: "vcc", x: 1, y: 0, label: "VCC (3.3 to 5 V)" },
      { id: "scl", x: 2, y: 0, label: "SCL (clock)" },
      { id: "sda", x: 3, y: 0, label: "SDA (data)" },
    ],
    box: { x: -3.8, y: -0.8, w: 10.6, h: 11.6 },
    defaults: { address: "0x3C", color: "white" },
    props: [
      { key: "address", label: "I²C address", kind: "choice", options: [{ value: "0x3C", label: "0x3C" }, { value: "0x3D", label: "0x3D" }] },
      { key: "color", label: "Pixel colour", kind: "choice", options: [{ value: "white", label: "White" }, { value: "blue", label: "Blue" }, { value: "yellowblue", label: "Yellow and blue" }] },
    ],
    learn: {
      what: "A small screen of 128 by 64 pixels that makes its own light, so it has no backlight and is very easy to read. The SSD1306 chip behind it keeps a picture in memory and lights the pixels that are set.",
      wiring: "Four wires: GND to GND, VCC to 5V, SCL to A5 and SDA to A4. Those two pins are the Uno's I²C bus. In a sketch, use the Adafruit_SSD1306 and Adafruit_GFX libraries: display.begin(SSD1306_SWITCHCAPVCC, 0x3C), draw, then display.display().",
      limits: "It only talks I²C at its address (0x3C, or 0x3D with the solder jumper moved). If a sketch says \"OLED not found\", check SDA and SCL and the power. The library must use SWITCHCAPVCC on a typical module, or the screen stays dark.",
    },
  },
  {
    type: "dht11",
    name: "Humidity sensor",
    category: "Input",
    blurb: "DHT11, temperature and humidity",
    pins: [
      { id: "vcc", x: 0, y: 0, label: "+ (3 to 5.5 V)" },
      { id: "data", x: 1, y: 0, label: "DATA" },
      { id: "gnd", x: 2, y: 0, label: "− (GND)" },
    ],
    box: { x: -2, y: -9.6, w: 6, h: 10.2 },
    defaults: { celsius: 22, humidity: 45 },
    props: [
      { key: "celsius", label: "Temperature", kind: "range", min: 0, max: 50, step: 1, unit: "°C", live: true, lowLabel: "0 °C", highLabel: "50 °C" },
      { key: "humidity", label: "Humidity", kind: "range", min: 20, max: 90, step: 1, unit: "%", live: true, lowLabel: "20 %", highLabel: "90 %" },
    ],
    learn: {
      what: "It measures air temperature and humidity, and sends both as a message of 40 bits over a single wire. A short pulse means 0 and a longer one means 1. The last 8 bits are a checksum, so the sketch can tell if the message was damaged.",
      wiring: "+ to 5V, − to GND and DATA to a digital pin such as 2. In a sketch, #include <DHT.h>, make a DHT dht(2, DHT11), call dht.begin(), then read dht.readTemperature() and dht.readHumidity().",
      limits: "Measures 0 to 50 °C to within 2 °C, and 20 to 90 % humidity to within 5 %. Read it at most once a second. If the sketch prints nan, no answer came: check DATA and the power.",
    },
  },
  {
    type: "keypad",
    name: "4×4 keypad",
    category: "Input",
    blurb: "16 keys on 8 wires",
    pins: [1, 2, 3, 4].map((n) => ({ id: `r${n}`, x: n - 1, y: 0, label: `Row ${n}` }))
      .concat([1, 2, 3, 4].map((n) => ({ id: `c${n}`, x: n + 3, y: 0, label: `Column ${n}` }))),
    box: { x: -5, y: -24, w: 17, h: 24.6 },
    defaults: {},
    props: [],
    learn: {
      what: "Sixteen push buttons arranged in a grid. Each key joins one row wire to one column wire, so 16 keys need only 8 pins. The sketch tests one column at a time, many times a second, to find which key is down.",
      wiring: "The eight pins go to eight digital pins, rows first. In a sketch, #include <Keypad.h>, list the keys and the pins, then call keypad.getKey(). No resistors are needed: the library uses the Uno's own pull-ups.",
      limits: "Two keys at once can be told apart. With three held at the corners of a rectangle, the fourth looks pressed as well, because current finds a way round through the others.",
    },
  },
  {
    type: "neopixel",
    name: "Light strip",
    category: "Output",
    blurb: "8 addressable RGB lights (WS2812)",
    pins: [
      { id: "vcc", x: 0, y: 0, label: "5V" },
      { id: "din", x: 0, y: 1, label: "DIN (data in)" },
      { id: "gnd", x: 0, y: 2, label: "GND" },
    ],
    box: { x: -0.6, y: -1.4, w: 22.6, h: 4.8 },
    defaults: {},
    props: [],
    learn: {
      what: "Eight RGB lights, each with a small chip inside, often sold as NeoPixels. The sketch sends 24 bits for each light down one wire. The first light keeps the first 24 bits and passes the rest along, so one pin can set hundreds of lights to different colours.",
      wiring: "5V to 5V, GND to GND and DIN to a digital pin such as 6. In a sketch, #include <Adafruit_NeoPixel.h>, call strip.begin(), set colours with strip.setPixelColor(n, strip.Color(r, g, b)), then strip.show() to send them.",
      limits: "Full white takes about 60 mA per light, so 8 lights can draw close to 500 mA: all that a USB port gives. Use strip.setBrightness() to stay well under. For real wiring, add a 330 Ω resistor in the data wire.",
    },
  },
  {
    type: "shiftreg",
    name: "Shift register",
    category: "Output",
    blurb: "74HC595, 8 outputs from 3 pins",
    pins: [
      { id: "qb", x: 0, y: 0, label: "QB (output 1)" },
      { id: "qc", x: 1, y: 0, label: "QC (output 2)" },
      { id: "qd", x: 2, y: 0, label: "QD (output 3)" },
      { id: "qe", x: 3, y: 0, label: "QE (output 4)" },
      { id: "qf", x: 4, y: 0, label: "QF (output 5)" },
      { id: "qg", x: 5, y: 0, label: "QG (output 6)" },
      { id: "qh", x: 6, y: 0, label: "QH (output 7)" },
      { id: "gnd", x: 7, y: 0, label: "GND" },
      { id: "vcc", x: 0, y: -3, label: "VCC (2 to 6 V)" },
      { id: "qa", x: 1, y: -3, label: "QA (output 0)" },
      { id: "ser", x: 2, y: -3, label: "SER (data)" },
      { id: "oe", x: 3, y: -3, label: "OE (outputs on when low)" },
      { id: "rclk", x: 4, y: -3, label: "RCLK (latch)" },
      { id: "srclk", x: 5, y: -3, label: "SRCLK (clock)" },
      { id: "srclr", x: 6, y: -3, label: "SRCLR (clears when low)" },
      { id: "qhs", x: 7, y: -3, label: "QH' (to the next chip)" },
    ],
    box: { x: -0.7, y: -3.5, w: 8.4, h: 4 },
    defaults: {},
    props: [],
    learn: {
      what: "A chip that takes 8 bits one at a time on one wire, then shows all 8 at once on its outputs. Each pulse on SRCLK moves one bit in. A pulse on RCLK copies them to the outputs. Three Uno pins can so control 8 outputs, or more with several chips in a row.",
      wiring: "Place it across the centre gap, notch to the left. VCC and SRCLR to 5V, GND and OE to GND. SER, SRCLK and RCLK go to three digital pins. In a sketch, set the latch LOW, call shiftOut(data, clock, MSBFIRST, value), then set the latch HIGH.",
      limits: "Each output can give about 20 mA, but the whole chip only 70 mA, so use 330 Ω or more with each LED. If SRCLR is left unconnected the chip may keep clearing itself; here it reads as low. Send bits with shiftOut(): SPI.transfer() does not reach the pins in this simulator.",
    },
  },
  {
    type: "rtc",
    name: "Clock module",
    category: "Input",
    blurb: "DS3231 real-time clock, I²C",
    pins: [
      { id: "gnd", x: 0, y: 0, label: "GND" },
      { id: "vcc", x: 1, y: 0, label: "VCC (2.3 to 5.5 V)" },
      { id: "sda", x: 2, y: 0, label: "SDA (data)" },
      { id: "scl", x: 3, y: 0, label: "SCL (clock)" },
    ],
    box: { x: -4, y: -9.8, w: 11, h: 10.4 },
    defaults: { start: "clock" },
    props: [
      { key: "start", label: "When the simulation starts", kind: "choice", options: [{ value: "clock", label: "Set to this computer's time" }, { value: "lost", label: "Never set (new battery)" }] },
    ],
    learn: {
      what: "A clock that keeps the date and time by itself. A coin cell on the module keeps it going when the project is switched off, which the Uno cannot do: millis() starts from zero every time.",
      wiring: "VCC to 5V, GND to GND, SDA to A4 and SCL to A5. In a sketch, #include <RTClib.h>, make an RTC_DS3231 rtc, call rtc.begin(), then read rtc.now(). If rtc.lostPower() is true, set the time once with rtc.adjust().",
      limits: "Good to about a minute a year. It answers at I²C address 0x68, so it can share A4 and A5 with an OLED. An MPU-6050 also starts at 0x68: join its AD0 pin to 3.3V to move it. The clock knows nothing of time zones or summer time. Its alarms and square-wave output are not simulated.",
    },
  },
  {
    type: "battery9v",
    name: "9V battery",
    category: "Power",
    blurb: "9 V, with snap connector",
    pins: [
      { id: "pos", x: 0, y: 0, label: "+ (red)" },
      { id: "neg", x: 2, y: 0, label: "− (black)" },
    ],
    box: { x: -4.5, y: -24, w: 11, h: 24.6 },
    defaults: {},
    props: [],
    learn: {
      what: "A 9 V alkaline battery. Small, high voltage, low capacity (about 550 mAh).",
      wiring: "Red lead is positive, black is negative. Run them to the + and − rails of the breadboard.",
      limits: "Internal resistance is about 1.7 Ω, so the voltage drops when you draw a lot of current. Never connect the two leads directly.",
    },
  },
  {
    type: "batteryAA2",
    name: "2 × AA holder",
    category: "Power",
    blurb: "3 V from two AA cells",
    pins: [
      { id: "pos", x: 0, y: 0, label: "+ (red)" },
      { id: "neg", x: 2, y: 0, label: "− (black)" },
    ],
    box: { x: -5.5, y: -26, w: 13, h: 26.6 },
    defaults: {},
    props: [],
    learn: {
      what: "Two 1.5 V AA cells in series make 3 V. AA cells hold far more energy than a 9 V battery.",
      wiring: "Red lead is positive, black is negative.",
      limits: "AA cells can deliver several amps into a short circuit, which heats wires quickly.",
    },
  },
  {
    type: "batteryAA4",
    name: "4 × AA holder",
    category: "Power",
    blurb: "6 V from four AA cells",
    pins: [
      { id: "pos", x: 0, y: 0, label: "+ (red)" },
      { id: "neg", x: 2, y: 0, label: "− (black)" },
    ],
    box: { x: -11.8, y: -26, w: 25.6, h: 26.6 },
    defaults: {},
    props: [],
    learn: {
      what: "Four 1.5 V AA cells in series make 6 V, a good match for small motors.",
      wiring: "Red lead is positive, black is negative.",
      limits: "AA cells can deliver several amps into a short circuit, which heats wires quickly.",
    },
  },
  {
    type: "coincell",
    name: "Coin cell",
    category: "Power",
    blurb: "CR2032, 3 V",
    pins: [
      { id: "pos", x: 0, y: 0, label: "+" },
      { id: "neg", x: 6, y: 0, label: "−" },
    ],
    box: { x: -1.6, y: -9.4, w: 9.2, h: 10 },
    defaults: {},
    props: [],
    learn: {
      what: "A CR2032 lithium coin cell in a holder. It gives 3 V but only a few milliamps.",
      wiring: "The pin marked + is positive.",
      limits: "High internal resistance limits it to roughly 20 mA. That is why an LED can run from one without a resistor.",
    },
  },
  {
    type: "resistor",
    name: "Resistor",
    category: "Basics",
    blurb: "Limits current",
    pins: [
      { id: "a", x: 0, y: 0, label: "Lead 1" },
      { id: "b", x: 4, y: 0, label: "Lead 2" },
    ],
    box: { x: -0.5, y: -0.9, w: 5, h: 1.8 },
    defaults: { ohms: 220 },
    props: [{ key: "ohms", label: "Resistance", kind: "ohms" }],
    learn: {
      what: "A resistor limits how much current flows. Ohm's law: current = voltage ÷ resistance.",
      wiring: "It works the same either way round. Put it in series with the part you want to protect.",
      limits: "This is a ¼ W resistor. Power = voltage × current; above 0.25 W it overheats.",
    },
  },
  {
    type: "led",
    name: "LED",
    category: "Basics",
    blurb: "5 mm, five colours",
    pins: [
      { id: "anode", x: 0, y: 0, label: "Anode (+, long leg)" },
      { id: "cathode", x: 1, y: 0, label: "Cathode (−, short leg)" },
    ],
    box: { x: -1, y: -5.4, w: 3, h: 6 },
    defaults: { color: "red" },
    props: [
      {
        key: "color",
        label: "Colour",
        kind: "choice",
        options: Object.entries(LED_COLORS).map(([value, s]) => ({ value, label: s.label })),
      },
    ],
    learn: {
      what: "A light-emitting diode. Current flows one way only, from the anode to the cathode, and makes light.",
      wiring: "The long leg (anode) goes toward +. Always add a resistor in series: (supply voltage − LED voltage) ÷ 0.02 A gives a safe value.",
      limits: "About 20 mA is full brightness. Above 30 mA it runs hot, and it burns out quickly past that.",
    },
  },
  {
    type: "diode",
    name: "Diode",
    category: "Basics",
    blurb: "1N4007, one-way valve",
    pins: [
      { id: "anode", x: 0, y: 0, label: "Anode" },
      { id: "cathode", x: 4, y: 0, label: "Cathode (stripe)" },
    ],
    box: { x: -0.5, y: -0.9, w: 5, h: 1.8 },
    defaults: {},
    props: [],
    learn: {
      what: "A diode lets current through in one direction and blocks it in the other.",
      wiring: "Current flows from the plain end to the striped end. It drops about 0.7 V on the way.",
      limits: "The 1N4007 handles 1 A forward.",
    },
  },
  {
    type: "capacitor",
    name: "Capacitor",
    category: "Basics",
    blurb: "Electrolytic, stores charge",
    pins: [
      { id: "pos", x: 0, y: 0, label: "+ (long leg)" },
      { id: "neg", x: 1, y: 0, label: "− (stripe)" },
    ],
    box: { x: -1.1, y: -6, w: 3.2, h: 6.6 },
    defaults: { farads: 0.0001 },
    props: [{ key: "farads", label: "Capacitance", kind: "farads" }],
    learn: {
      what: "A capacitor stores charge. It fills through a resistor over time: after R × C seconds it reaches about 63 %.",
      wiring: "Electrolytic capacitors are polarised. The striped side is negative.",
      limits: "Rated 16 V. Reverse voltage damages a real one.",
    },
  },
  {
    type: "button",
    name: "Push button",
    category: "Input",
    blurb: "Momentary tactile switch",
    pins: [
      { id: "a1", x: 0, y: 0, label: "Side A" },
      { id: "b1", x: 2, y: 0, label: "Side B" },
      { id: "a2", x: 0, y: 3, label: "Side A" },
      { id: "b2", x: 2, y: 3, label: "Side B" },
    ],
    box: { x: -0.6, y: -0.6, w: 3.2, h: 4.2 },
    defaults: {},
    props: [],
    learn: {
      what: "Press to connect, release to disconnect.",
      wiring: "Place it across the centre gap. The two legs on each side are always joined; pressing joins side A to side B.",
      limits: "Rated 50 mA. Use it to signal, not to switch heavy loads.",
    },
  },
  {
    type: "switch",
    name: "Slide switch",
    category: "Input",
    blurb: "SPDT, stays where you put it",
    pins: [
      { id: "p1", x: 0, y: 0, label: "Throw 1" },
      { id: "com", x: 1, y: 0, label: "Common" },
      { id: "p2", x: 2, y: 0, label: "Throw 2" },
    ],
    box: { x: -1, y: -3.4, w: 4, h: 4 },
    defaults: { pos: 0 },
    props: [],
    learn: {
      what: "A slide switch connects the middle pin to one side or the other.",
      wiring: "Use the middle pin and one outer pin for a simple on/off switch.",
      limits: "Rated 300 mA.",
    },
  },
  {
    type: "pot",
    name: "Potentiometer",
    category: "Input",
    blurb: "Variable resistor, 10 kΩ",
    pins: [
      { id: "a", x: 0, y: 0, label: "End 1" },
      { id: "w", x: 1, y: 0, label: "Wiper" },
      { id: "b", x: 2, y: 0, label: "End 2" },
    ],
    box: { x: -1.6, y: -5.6, w: 5.2, h: 6.2 },
    defaults: { ohms: 10000, t: 0.5 },
    props: [
      { key: "ohms", label: "Total resistance", kind: "ohms" },
      { key: "t", label: "Knob position", kind: "range", live: true, lowLabel: "End 1", highLabel: "End 2" },
    ],
    learn: {
      what: "A resistor with a sliding contact. Turning the knob moves the wiper along the track.",
      wiring: "Outer pins to + and −, and the middle pin gives a voltage you can dial between them.",
      limits: "The track is rated 0.1 W. Do not use it to dim a load directly.",
    },
  },
  {
    type: "ldr",
    name: "Light sensor",
    category: "Input",
    blurb: "Photoresistor (LDR)",
    pins: [
      { id: "a", x: 0, y: 0, label: "Lead 1" },
      { id: "b", x: 1, y: 0, label: "Lead 2" },
    ],
    box: { x: -1, y: -4.6, w: 3, h: 5.2 },
    defaults: { t: 0.5 },
    props: [{ key: "t", label: "Light level", kind: "range", live: true, lowLabel: "Dark", highLabel: "Bright" }],
    learn: {
      what: "Its resistance falls as more light hits it: about 1 MΩ in the dark, 1 kΩ in bright light.",
      wiring: "Pair it with a fixed resistor to make a voltage divider that tracks light.",
      limits: "Slow to respond, a few tens of milliseconds.",
    },
  },
  {
    type: "buzzer",
    name: "Buzzer",
    category: "Output",
    blurb: "Active piezo, 2.3 kHz",
    pins: [
      { id: "pos", x: 0, y: 0, label: "+" },
      { id: "neg", x: 3, y: 0, label: "−" },
    ],
    box: { x: -1.2, y: -2.7, w: 5.4, h: 5.4 },
    defaults: {},
    props: [],
    learn: {
      what: "An active buzzer has its own oscillator. Give it power and it beeps.",
      wiring: "The pin marked + goes toward positive. It stays silent the wrong way round.",
      limits: "Runs from 3 to 12 V and draws about 20 mA at 5 V.",
    },
  },
  {
    type: "motor",
    name: "DC motor",
    category: "Output",
    blurb: "Hobby motor, 3 to 6 V",
    pins: [
      { id: "pos", x: 0, y: 0, label: "Terminal +" },
      { id: "neg", x: 2, y: 0, label: "Terminal −" },
    ],
    box: { x: -4.2, y: -12.6, w: 10.4, h: 13.2 },
    defaults: {},
    props: [],
    learn: {
      what: "A brushed DC motor. More voltage spins it faster; swapping the leads reverses it.",
      wiring: "Connect straight to a battery, or through a switch.",
      limits: "Draws about 0.5 A at start-up from 3 V, far more than a microcontroller pin can supply.",
    },
  },
  {
    type: "meter",
    name: "Multimeter",
    category: "Instruments",
    blurb: "Measures volts and amps",
    pins: [
      { id: "com", x: 0, y: 0, label: "COM (black)" },
      { id: "v", x: 3, y: 0, label: "V / A (red)" },
    ],
    box: { x: -4.5, y: -22, w: 12, h: 23 },
    defaults: { mode: "V" },
    props: [
      {
        key: "mode",
        label: "Mode",
        kind: "choice",
        options: [
          { value: "V", label: "Voltage" },
          { value: "A", label: "Current" },
        ],
      },
    ],
    learn: {
      what: "A multimeter shows what is happening in a circuit.",
      wiring:
        "Voltage: touch the probes across a part, in parallel. Current: break the circuit and put the meter in the gap, in series.",
      limits: "In current mode the meter is nearly a plain wire. Putting it across a battery is a short circuit.",
    },
  },
  {
    type: "stepper",
    name: "Stepper motor",
    category: "Output",
    blurb: "28BYJ-48 with ULN2003 driver board",
    pins: [
      { id: "in1", x: 0, y: 0, label: "IN1" },
      { id: "in2", x: 1, y: 0, label: "IN2" },
      { id: "in3", x: 2, y: 0, label: "IN3" },
      { id: "in4", x: 3, y: 0, label: "IN4" },
      { id: "gnd", x: 5, y: 0, label: "− (GND)" },
      { id: "vcc", x: 6, y: 0, label: "+ (5 V)" },
    ],
    box: { x: -4, y: -28, w: 14, h: 28.6 },
    defaults: {},
    props: [],
    learn: {
      what: "A motor that turns in small, equal steps, so a sketch can move it by an exact amount without a sensor. Four coils pull its rotor round in turn, and gears inside slow it down 64 times: 2048 full steps make one turn of the shaft. The driver board switches the coils, as they need far more current than a pin can give.",
      wiring: "− to GND, + to 5V, and IN1 to IN4 to four digital pins such as 8 to 11. In a sketch, #include <Stepper.h> and make a Stepper motor(2048, 8, 10, 9, 11). Note the order: IN1, IN3, IN2, IN4. Then call setSpeed(10) and step(2048). A negative number turns it the other way.",
      limits: "It keeps up with about 500 full steps a second, which is 15 turns a minute. Any faster and it stalls, though the sketch cannot tell. Two coils on draw about 170 mA, even when it is holding still. The real gears are 63.68 to 1, so a real shaft needs about 2038 steps for a turn; here it is exactly 2048. The load on the shaft and slow speeding-up are not simulated.",
    },
  },
  {
    type: "l293d",
    name: "Motor driver",
    category: "Output",
    blurb: "L293D, runs motors both ways",
    pins: [
      { id: "en1", x: 0, y: 0, label: "EN1,2 (outputs 1 and 2 on when high)" },
      { id: "a1", x: 1, y: 0, label: "1A (input 1)" },
      { id: "y1", x: 2, y: 0, label: "1Y (output 1)" },
      { id: "gnd1", x: 3, y: 0, label: "GND" },
      { id: "gnd2", x: 4, y: 0, label: "GND" },
      { id: "y2", x: 5, y: 0, label: "2Y (output 2)" },
      { id: "a2", x: 6, y: 0, label: "2A (input 2)" },
      { id: "vcc2", x: 7, y: 0, label: "VCC2 (motor supply)" },
      { id: "vcc1", x: 0, y: -3, label: "VCC1 (5 V for the chip)" },
      { id: "a4", x: 1, y: -3, label: "4A (input 4)" },
      { id: "y4", x: 2, y: -3, label: "4Y (output 4)" },
      { id: "gnd4", x: 3, y: -3, label: "GND" },
      { id: "gnd3", x: 4, y: -3, label: "GND" },
      { id: "y3", x: 5, y: -3, label: "3Y (output 3)" },
      { id: "a3", x: 6, y: -3, label: "3A (input 3)" },
      { id: "en2", x: 7, y: -3, label: "EN3,4 (outputs 3 and 4 on when high)" },
    ],
    box: { x: -0.7, y: -3.5, w: 8.4, h: 4 },
    defaults: {},
    props: [],
    learn: {
      what: "Four strong switches, used in pairs. A motor between two outputs turns one way when the first is high and the second low, and the other way when they swap. This is called an H-bridge. The Uno's pins only give the orders: the motor's current comes from its own supply.",
      wiring: "Place it across the centre gap, notch to the left. VCC1 to 5V for the chip, VCC2 to the motor battery's +, and all grounds together: battery −, chip GND and Arduino GND. The motor goes between 1Y and 2Y, 1A and 2A go to digital pins, and EN1,2 goes to a PWM pin, where analogWrite sets the speed.",
      limits: "600 mA for each output, with short peaks of 1.2 A. The chip loses 1.5 to 2.6 V, so a 6 V battery gives the motor about 4.5 V. VCC2 should be at least as high as VCC1, up to 36 V. If it gets too hot it switches off until it cools. An input or enable pin left unconnected counts as low here; on a real chip it may float high, so connect it.",
    },
  },
  {
    type: "matrix8x8",
    name: "LED matrix",
    category: "Output",
    blurb: "8×8 LEDs with a MAX7219 chip",
    pins: [
      { id: "vcc", x: 0, y: 0, label: "VCC (5 V)" },
      { id: "gnd", x: 1, y: 0, label: "GND" },
      { id: "din", x: 2, y: 0, label: "DIN (data in)" },
      { id: "cs", x: 3, y: 0, label: "CS (chip select)" },
      { id: "clk", x: 4, y: 0, label: "CLK (clock)" },
      { id: "dout", x: 6, y: 0, label: "DOUT (to the next module)" },
    ],
    box: { x: -3.7, y: -19.8, w: 13.4, h: 20.4 },
    defaults: {},
    props: [],
    learn: {
      what: "64 LEDs in a square, and a chip that lights them one row at a time, so fast that the eye sees them all. The sketch sends the chip 16 bits at a time: a register number, then a value. Registers 1 to 8 hold the picture, one row each, and the others set it up.",
      wiring: "VCC to 5V, GND to GND, and DIN, CS and CLK to three digital pins. Set CS LOW, use shiftOut() for the register and then the value, and set CS HIGH. In setup(), send 7 to register 11 (use all rows), 1 to register 12 (wake up) and a brightness of 0 to 15 to register 10. The SPI library works too, with DIN on 11 and CLK on 13. To add a module, join DOUT to its DIN and share the other wires.",
      limits: "Needs 4 to 5.5 V. With every LED on at full brightness it draws about 320 mA, so keep the brightness low on USB power. Here register 1 is the top row and the highest bit is the left-hand LED; some real modules are turned a quarter or mirrored. The chip keeps its last picture when the Arduino restarts.",
    },
  },
  {
    type: "bargraph",
    name: "LED bar graph",
    category: "Output",
    blurb: "10 LEDs in a row",
    pins: Array.from({ length: 10 }, (_, i) => ({ id: `a${i + 1}`, x: i, y: -3, label: `Anode ${i + 1} (+)` }))
      .concat(Array.from({ length: 10 }, (_, i) => ({ id: `k${i + 1}`, x: i, y: 0, label: `Cathode ${i + 1} (−)` }))),
    box: { x: -0.7, y: -3.5, w: 10.4, h: 4 },
    defaults: { color: "red" },
    props: [{ key: "color", label: "Colour", kind: "choice", options: ["red", "yellow", "green", "blue"].map((value) => ({ value, label: LED_COLORS[value].label })) }],
    learn: {
      what: "Ten separate LEDs in one package, side by side. Lighting more of them in a row shows a level, such as volume, battery charge or a sensor reading.",
      wiring: "Place it across the centre gap. Each LED has its own anode on one side and its own cathode straight across on the other. Send each anode to a digital pin, and each cathode through its own resistor (220 Ω to 1 kΩ) to ground.",
      limits: "Each segment is an ordinary LED: about 2 V (3 V for blue) and 20 mA. Ten at 20 mA would be the most the whole Uno can supply, so use 330 Ω or more. Real ones have no plain mark for the anode side: if it stays dark, turn it round.",
    },
  },
  {
    type: "joystick",
    name: "Joystick",
    category: "Input",
    blurb: "KY-023, two axes and a push switch",
    pins: [
      { id: "gnd", x: 0, y: 0, label: "GND" },
      { id: "vcc", x: 0, y: 1, label: "+5V" },
      { id: "vrx", x: 0, y: 2, label: "VRx (left to right)" },
      { id: "vry", x: 0, y: 3, label: "VRy (up to down)" },
      { id: "sw", x: 0, y: 4, label: "SW (push switch)" },
    ],
    box: { x: -0.6, y: -3.4, w: 15, h: 10.8 },
    defaults: { x: 0, y: 0 },
    props: [
      { key: "x", label: "Left and right", kind: "range", min: -100, max: 100, step: 1, unit: "%", live: true, lowLabel: "Left", highLabel: "Right" },
      { key: "y", label: "Up and down", kind: "range", min: -100, max: 100, step: 1, unit: "%", live: true, lowLabel: "Up", highLabel: "Down" },
    ],
    learn: {
      what: "The thumb stick of a game controller. Under it are two potentiometers, one for each direction, so tilting the stick changes two voltages. Pushing the stick straight down closes a switch. Springs bring it back to the middle when you let go.",
      wiring: "GND to GND, +5V to 5V, VRx to A0, VRy to A1 and SW to a digital pin such as 2. analogRead() gives about 512 in the middle, 0 at the left or top and 1023 at the right or bottom. The switch only joins SW to GND, so use pinMode(2, INPUT_PULLUP): it reads LOW while pushed.",
      limits: "On the bench, let go and the stick springs back; a slider holds it where you put it. A real stick rests a little off 512 and jitters by a few counts, so sketches should ignore small movements near the middle. This one is exact.",
    },
  },
  {
    type: "rotary",
    name: "Rotary encoder",
    category: "Input",
    blurb: "KY-040, a knob that turns for ever",
    pins: [
      { id: "clk", x: 0, y: 0, label: "CLK" },
      { id: "dt", x: 0, y: 1, label: "DT" },
      { id: "sw", x: 0, y: 2, label: "SW (push switch)" },
      { id: "vcc", x: 0, y: 3, label: "+ (3.3 to 5 V)" },
      { id: "gnd", x: 0, y: 4, label: "GND" },
    ],
    box: { x: -0.6, y: -2.4, w: 12, h: 8.8 },
    defaults: { turns: 0 },
    props: [],
    learn: {
      what: "A knob with no end stops. It clicks 20 times in a full turn, and each click sends one pulse on CLK and one on DT. The pulse that comes first tells the direction: CLK first is clockwise, DT first is anticlockwise. The sketch counts the pulses. Pushing the knob closes a switch.",
      wiring: "+ to 5V and GND to GND. CLK goes to pin 2 or 3, so that a change can call an interrupt, and DT to any other digital pin. When CLK goes LOW, read DT: HIGH means clockwise. SW only joins to GND, so give it pinMode(pin, INPUT_PULLUP). CLK and DT have resistors on the module.",
      limits: "It says how far it turned, not where it is, so every sketch starts from its own zero. A sketch that polls must look every few milliseconds: a long delay() misses clicks. Here a quick turn plays out at up to 40 clicks a second. Real contacts also bounce for a millisecond or two, which can count extra clicks; these do not.",
    },
  },
  {
    type: "pir",
    name: "Motion sensor",
    category: "Input",
    blurb: "HC-SR501, sees people move",
    pins: [
      { id: "vcc", x: 0, y: 0, label: "VCC (4.5 to 20 V)" },
      { id: "out", x: 1, y: 0, label: "OUT" },
      { id: "gnd", x: 2, y: 0, label: "GND" },
    ],
    box: { x: -5.6, y: -10.6, w: 13.2, h: 11.2 },
    defaults: { motion: "no", hold: 3, mode: "H" },
    props: [
      { key: "motion", label: "In front of the sensor", kind: "choice", options: [{ value: "no", label: "Nobody moving" }, { value: "yes", label: "Someone moving" }] },
      { key: "hold", label: "Hold time (Tx knob)", kind: "range", min: 3, max: 300, step: 1, unit: "s", live: true, lowLabel: "3 s", highLabel: "5 min" },
      { key: "mode", label: "Jumper", kind: "choice", options: [{ value: "H", label: "H: repeat trigger" }, { value: "L", label: "L: single trigger" }] },
    ],
    learn: {
      what: "A passive infrared (PIR) sensor. Behind the white dome is a chip that feels body heat, and the dome splits the view into zones. When something warm moves from one zone to another, OUT goes HIGH and stays there for the hold time. With the jumper at H, more movement starts the hold time again. At L it always ends on time.",
      wiring: "VCC to 5V, GND to GND and OUT to a digital pin such as 2. Then digitalRead(2) is HIGH when someone moves. OUT is 3.3 V, which the Uno reads as HIGH, and it needs no resistor.",
      limits: "It sees movement, not presence: someone sitting still disappears. After OUT goes LOW the sensor ignores everything for 2.5 seconds. A real one needs up to a minute after power-on to settle, and may give false alarms meanwhile; here it takes 2 seconds and stays LOW. Its range knob (3 to 7 m) is not simulated. OUT can only signal: do not run a load from it.",
    },
  },
  {
    type: "mpu6050",
    name: "Accelerometer",
    category: "Input",
    blurb: "MPU-6050, feels tilt and turning, I²C",
    pins: [
      { id: "vcc", x: 0, y: 0, label: "VCC (3 to 5 V)" },
      { id: "gnd", x: 1, y: 0, label: "GND" },
      { id: "scl", x: 2, y: 0, label: "SCL (clock)" },
      { id: "sda", x: 3, y: 0, label: "SDA (data)" },
      { id: "xda", x: 4, y: 0, label: "XDA (not used)" },
      { id: "xcl", x: 5, y: 0, label: "XCL (not used)" },
      { id: "ad0", x: 6, y: 0, label: "AD0 (address)" },
      { id: "int", x: 7, y: 0, label: "INT (not simulated)" },
    ],
    box: { x: -0.8, y: -7, w: 8.6, h: 7.6 },
    defaults: { pitch: 0, roll: 0, celsius: 25 },
    props: [
      { key: "pitch", label: "Pitch (about Y)", kind: "range", min: -90, max: 90, step: 1, unit: "°", live: true, lowLabel: "−90°", highLabel: "90°" },
      { key: "roll", label: "Roll (about X)", kind: "range", min: -180, max: 180, step: 1, unit: "°", live: true, lowLabel: "−180°", highLabel: "180°" },
      { key: "celsius", label: "Temperature", kind: "range", min: -40, max: 85, step: 1, unit: "°C", live: true, lowLabel: "−40 °C", highLabel: "85 °C" },
    ],
    learn: {
      what: "It feels acceleration and rotation along three axes, like the sensor that turns a phone's screen. Lying still it only feels gravity, 1 g straight up. How that is shared between X, Y and Z tells the tilt. The gyroscope measures how fast it turns, in degrees a second, and reads 0 when it stops.",
      wiring: "VCC to 5V, GND to GND, SCL to A5 and SDA to A4. Its address is 0x68; joining AD0 to 3.3V makes it 0x69. It starts asleep, so a sketch must first write 0 to register 0x6B. Then read 14 bytes from register 0x3B. At first 16384 means 1 g, and 131 means 1 degree a second.",
      limits: "Move a slider and the board turns there smoothly, at up to 180 degrees a second. Only gravity is felt, not shaking, and there is no yaw. A real one has noise and small offsets, and adding up its gyroscope readings drifts over time; this one is exact. The INT pin, FIFO buffer and built-in motion processor (DMP) are not simulated, so libraries that use them will not work.",
    },
  },
  {
    type: "soil",
    name: "Soil moisture sensor",
    category: "Input",
    blurb: "Capacitive, analog output",
    pins: [
      { id: "gnd", x: 0, y: 0, label: "GND" },
      { id: "vcc", x: 1, y: 0, label: "VCC (3.3 to 5.5 V)" },
      { id: "aout", x: 2, y: 0, label: "AOUT (analog)" },
    ],
    box: { x: -8.4, y: -0.6, w: 18.8, h: 40 },
    defaults: { moisture: 40 },
    props: [
      { key: "moisture", label: "Soil moisture", kind: "range", min: 0, max: 100, step: 1, unit: "%", live: true, lowLabel: "Bone dry", highLabel: "Soaked" },
    ],
    learn: {
      what: "It tells how wet soil is without any bare metal touching it. Two copper areas inside the blade form a capacitor, and water around them raises its capacitance. The module turns that into a voltage that goes down as the soil gets wetter: about 2.5 V in dry air and 1.3 V in water.",
      wiring: "VCC to 5V, GND to GND and AOUT to an analog pin such as A0. analogRead() gives about 520 when dry and 260 when soaked, so a lower number means wetter. Use map() to turn it into a percentage.",
      limits: "Each sensor, and each kind of soil, reads differently: note the number in air and in a glass of water, and use those two in the sketch. Here the voltage falls evenly between the two; a real one does so only roughly. Keep the parts at the top dry: only the blade is waterproof.",
    },
  },
  ...ANALOG_DEFS,
];

export const CATALOG: Record<PartType, PartDef> = Object.fromEntries(defs.map((d) => [d.type, d])) as Record<
  PartType,
  PartDef
>;
export const CATALOG_LIST = defs;
export const CATEGORIES: PartDef["category"][] = ["Boards", "Power", "Basics", "Input", "Output", "Instruments"];

/* ---------- Value formatting ---------- */

export function formatSI(value: number, unit: string, digits = 3): string {
  if (!isFinite(value)) return `– ${unit}`;
  const abs = Math.abs(value);
  if (abs < 1e-12) return `0 ${unit}`;
  const steps: [number, string][] = [
    [1e6, "M"], [1e3, "k"], [1, ""], [1e-3, "m"], [1e-6, "µ"], [1e-9, "n"], [1e-12, "p"],
  ];
  for (const [f, p] of steps) {
    if (abs >= f * 0.9995) {
      return `${parseFloat((value / f).toPrecision(digits))} ${p}${unit}`;
    }
  }
  return `${value.toExponential(1)} ${unit}`;
}

/** Parse entries like "4.7k", "220", "1M", "100u", "10n". */
export function parseSI(text: string): number | null {
  const m = text.trim().replace(/,/g, ".").match(/^([0-9]*\.?[0-9]+)\s*([pnuµmkKMR]?)/);
  if (!m) return null;
  const mult: Record<string, number> = { p: 1e-12, n: 1e-9, u: 1e-6, "µ": 1e-6, m: 1e-3, k: 1e3, K: 1e3, M: 1e6, R: 1, "": 1 };
  const v = parseFloat(m[1]) * mult[m[2]];
  return isFinite(v) && v > 0 ? v : null;
}

const BAND_COLORS = ["#1b1b1b", "#7a4a21", "#d62d20", "#f08a1c", "#f2d21b", "#2f9e44", "#2463c9", "#8a4fc2", "#8d9296", "#f4f4f4"];

/** Four-band resistor colour code for a value in ohms (5 % gold tolerance band). */
export function resistorBands(ohms: number): string[] {
  let exp = Math.floor(Math.log10(ohms)) - 1;
  let sig = Math.round(ohms / Math.pow(10, exp));
  if (sig >= 100) {
    sig = 10;
    exp += 1;
  }
  const mult = exp === -1 ? "#c9a227" : exp === -2 ? "#b9bcc0" : BAND_COLORS[Math.max(0, Math.min(9, exp))];
  return [BAND_COLORS[Math.floor(sig / 10)], BAND_COLORS[sig % 10], mult, "#c9a227"];
}
