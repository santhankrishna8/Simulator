/**
 * Digital devices that need exact timing: the chip's pin changes reach them with
 * their CPU cycle number, and what they drive back goes to the chip at an exact cycle.
 * The circuit solver only moves in 0.2 ms steps, far too coarse for a 10 µs trigger pulse.
 */
import { Hd44780, type LcdLive } from "./hd44780";
import type { I2cSlave } from "./i2c";
import { Ssd1306, type OledLive } from "./ssd1306";
import { CPU_HZ, type PinMode } from "./mcu";
import { Ds3231 } from "./ds3231";
import type { MatrixLive } from "./max7219";
import { KEYPAD } from "./pins";

export type { LcdLive };

export interface DeviceLive {
  /** Servo horn angle in degrees. */
  deg?: number;
  lcd?: LcdLive & { contrast: number; backlight: number };
  oled?: OledLive;
  /** Colour of each light on a strip, 0..255 per channel. */
  pixels?: [number, number, number][];
  extra?: Record<string, string>;
  matrix?: MatrixLive;
  /** Brightness 0..1 of each indicator light. */
  channels?: Record<string, number>;
}

/** Something a device wants the person to know. `key` tells its warnings apart. */
export interface DeviceWarning {
  key: string;
  level: "danger" | "warn" | "info";
  title: string;
  why: string;
  fix: string;
}

export interface DeviceCtx {
  /** Current CPU cycle. */
  cycles(): number;
  /** Run `fn` after this many CPU cycles. */
  schedule(cycles: number, fn: () => void): void;
  /** The device drives one of its output pins to a level. */
  drive(pin: string, level: boolean): void;
}

export interface DeviceEnv {
  /** Voltage at one of the device's pins. */
  v(pin: string): number;
  /** Seconds of simulated time this step covers. */
  dt: number;
  /** Supply minus ground, in volts. */
  vcc: number;
  /** Current through one of the device's switches, in amps. */
  amps(name: string): number;
  /** Total current drawn from the backlight diode, for the LCD. */
  backlightAmps: number;
}

/** Ohms of a pin that is not driving. */
const OPEN = 1e9;

const us = (micro: number) => Math.round((micro * CPU_HZ) / 1e6);
const cyclesToUs = (c: number) => (c * 1e6) / CPU_HZ;

/** Something wrong with how a device is wired or used, to show as a warning. */
export interface Problem {
  level: "danger" | "warn" | "info";
  title: string;
  why: string;
  fix: string;
}

/** What a device can look at to find a problem. */
export interface Look {
  /** Voltage at one of the device's pins, relative to its ground. */
  v(pin: string): number;
  /** How the Uno has set the pin that this one is wired to. */
  mode(pin: string): PinMode | "off" | undefined;
}

export abstract class Device {
  /** Pins this device listens to. */
  abstract readonly inputs: readonly string[];
  /** Pins this device drives, whose level reaches the chip at an exact cycle. */
  readonly drives: readonly string[] = [];
  powered = false;
  /** Supply voltage in the last solver step. It outlasts a frame, so outputs do not dip when the next begins. */
  vcc = 0;
  /** Total current flowing out of the driven pins, in amps, from the last solver step. */
  outAmps = 0;
  outputs: Record<string, boolean> = {};
  props: Record<string, number | string> = {};
  /** The user is pressing the part itself (a joystick's stick, say). */
  pushed = false;

  constructor(protected ctx: DeviceCtx) {}

  /** An input pin changed level. */
  input(pin: string, level: boolean): void {
    void pin;
    void level;
  }
  /** The Uno changed how it drives a pin this device is wired to, or let go of it. */
  line(pin: string, mode: PinMode): void {
    void pin;
    void mode;
  }
  /** Whether the device, rather than the circuit solver, decides what the chip reads on this pin now. */
  decides(pin: string): boolean {
    return this.powered && this.drives.includes(pin);
  }
  /** How a driven pin looks to the circuit: a voltage behind a resistance. */
  driver(pin: string, vcc: number): { v: number; r: number } {
    void vcc;
    return { v: this.outputs[pin] ? 5 : 0, r: this.powered ? 50 : OPEN };
  }
  /** Resistance of one of the switches inside the device. */
  ohms(name: string): number {
    void name;
    return OPEN;
  }
  /** Advance analog behaviour (motion, power) by one solver step. */
  step(env: DeviceEnv): void {
    void env;
  }
  /** The Uno restarted; forget anything tied to its old program. */
  onChipReset(): void {}
  /** Called while the device has power, to explain a mistake in its wiring. */
  problem(look: Look): Problem | null {
    void look;
    return null;
  }
  /** Ohms across the device's supply pins. */
  abstract load(): number;
  abstract live(): DeviceLive;
  /** Problems to show while the device has power. */
  warnings(): DeviceWarning[] {
    return [];
  }
}

/* ---------- Servo (SG90 class) ---------- */

export class Servo extends Device {
  readonly inputs = ["sig"] as const;
  private riseAt = -1;
  private pulseUs = 0;
  private target = 90;
  private angle = 90;
  private moving = false;

  input(pin: string, level: boolean) {
    if (pin !== "sig") return;
    const now = this.ctx.cycles();
    if (level) {
      this.riseAt = now;
      return;
    }
    if (this.riseAt < 0) return;
    const width = cyclesToUs(now - this.riseAt);
    this.riseAt = -1;
    // Pulses outside this window are not servo signals (a plain digital output, say).
    if (width < 400 || width > 2700) return;
    this.pulseUs = Math.round(width);
    // The Arduino Servo library maps 0 to 180 degrees onto 544 to 2400 µs.
    this.target = Math.min(180, Math.max(0, ((width - 544) / (2400 - 544)) * 180));
  }

  step(env: DeviceEnv) {
    this.powered = env.vcc >= 4.0;
    if (!this.powered) {
      this.moving = false;
      return;
    }
    // About 0.1 s per 60 degrees with no load.
    const maxStep = 600 * env.dt;
    const err = this.target - this.angle;
    this.moving = Math.abs(err) > 0.3;
    this.angle += Math.abs(err) <= maxStep ? err : Math.sign(err) * maxStep;
  }

  onChipReset() {
    this.riseAt = -1;
  }

  load() {
    // Idle about 10 mA; moving about 200 mA, from the supply.
    return this.moving ? 25 : 500;
  }

  live(): DeviceLive {
    return {
      deg: this.angle,
      extra: {
        Angle: `${this.angle.toFixed(0)}°`,
        "Commanded angle": this.pulseUs ? `${this.target.toFixed(0)}°` : "no signal yet",
        "Pulse width": this.pulseUs ? `${this.pulseUs} µs` : "–",
        State: !this.powered ? "No power (needs 4 to 6 V)" : this.moving ? "Moving" : "Holding",
      },
    };
  }
}

/* ---------- HC-SR04 ultrasonic ranger ---------- */

const SPEED_OF_SOUND = 343.4; // m/s at 20 °C

export class HcSr04 extends Device {
  readonly inputs = ["trig"] as const;
  readonly drives = ["echo"];
  private trigAt = -1;
  private busy = false;
  private lastCm = 0;

  input(pin: string, level: boolean) {
    if (pin !== "trig") return;
    const now = this.ctx.cycles();
    if (level) {
      this.trigAt = now;
      return;
    }
    if (this.trigAt < 0) return;
    const width = cyclesToUs(now - this.trigAt);
    this.trigAt = -1;
    if (width >= 8 && !this.busy && this.powered) this.measure();
  }

  private measure() {
    this.busy = true;
    const cm = Math.min(400, Math.max(2, Number(this.props.cm ?? 100)));
    this.lastCm = cm;
    // Nothing in range: the module holds ECHO high for about 38 ms and gives up.
    const echoUs = cm >= 400 ? 38_000 : (cm * 2 * 1e4) / SPEED_OF_SOUND;
    // The module sends eight 40 kHz bursts (about 200 µs) before it listens.
    this.ctx.schedule(us(500), () => {
      this.ctx.drive("echo", true);
      this.ctx.schedule(us(echoUs), () => {
        this.ctx.drive("echo", false);
        this.busy = false;
      });
    });
  }

  step(env: DeviceEnv) {
    this.powered = env.vcc >= 4.5;
  }

  onChipReset() {
    this.trigAt = -1;
    this.busy = false;
    this.outputs.echo = false;
  }

  load() {
    return 333; // about 15 mA
  }

  live(): DeviceLive {
    return {
      extra: {
        "Object distance": `${Number(this.props.cm ?? 100)} cm`,
        "Last echo": this.lastCm ? `${Math.round((this.lastCm * 2 * 1e4) / SPEED_OF_SOUND)} µs` : "–",
        State: !this.powered ? "No power (needs 5 V)" : this.busy ? "Measuring" : "Ready",
      },
    };
  }
}

/* ---------- 16x2 character LCD (HD44780) ---------- */

export class Lcd1602 extends Device {
  readonly inputs = ["rs", "rw", "e", "d0", "d1", "d2", "d3", "d4", "d5", "d6", "d7"] as const;
  private chip = new Hd44780();
  private level: Record<string, boolean> = {};
  private contrast = 0;
  private backlight = 0;

  input(pin: string, level: boolean) {
    const was = this.level[pin];
    this.level[pin] = level;
    if (pin !== "e" || level || !was || !this.powered) return;
    if (this.level.rw) return; // reads are not modelled
    const l = this.level;
    // 8-bit wiring uses D0..D7. In 4-bit mode the chip ignores D0..D3.
    const bus = (l.d7 ? 128 : 0) | (l.d6 ? 64 : 0) | (l.d5 ? 32 : 0) | (l.d4 ? 16 : 0) | (l.d3 ? 8 : 0) | (l.d2 ? 4 : 0) | (l.d1 ? 2 : 0) | (l.d0 ? 1 : 0);
    this.chip.latch(!!l.rs, bus);
  }

  step(env: DeviceEnv) {
    const was = this.powered;
    this.powered = env.vcc >= 4.0;
    if (was && !this.powered) this.chip = new Hd44780(); // losing power wipes the display
    // V0 sets contrast: best near 0.5 V, fading to invisible by about 2 V; at 0 V everything goes dark.
    const v0 = env.v("v0");
    this.contrast = v0 >= 2.2 ? 0 : v0 > 0.3 ? 1 - (v0 - 0.3) / 1.9 : 1;
    // A module's backlight looks fully lit at around 15 mA.
    this.backlight = Math.min(1, env.backlightAmps / 0.015);
    this.tooDark = v0 < 0.08;
  }

  tooDark = false;

  load() {
    return 5000; // about 1 mA for the logic
  }

  live(): DeviceLive {
    const lcd = this.chip.snapshot();
    return {
      lcd: { ...lcd, on: lcd.on && this.powered, contrast: this.tooDark ? 1 : this.contrast, backlight: this.backlight, blocks: this.powered && (lcd.blocks || this.tooDark) },
      extra: {
        Display: !this.powered ? "No power" : lcd.blocks ? "Not initialised" : lcd.on ? "On" : "Off",
        Contrast: !this.powered ? "–" : this.tooDark ? "Too dark (V0 near 0 V)" : this.contrast < 0.15 ? "Too faint (V0 too high)" : "Readable",
        Backlight: this.backlight > 0.05 ? "On" : "Off",
      },
    };
  }
}

/* ---------- 128x64 OLED (SSD1306, I²C) ---------- */

/** A device on the I²C bus. */
export abstract class I2cDevice extends Device {
  readonly inputs = [] as const;
  /** SDA and SCL are wired to the Uno's A4 and A5. Set by the engine. */
  onBus = false;
  abstract get address(): number;
  abstract get slave(): I2cSlave;
}

export class Oled extends I2cDevice {
  chip = new Ssd1306();

  get address(): number {
    return parseInt(String(this.props.address ?? "0x3C"), 16) || 0x3c;
  }

  get slave(): I2cSlave {
    return this.chip;
  }

  step(env: DeviceEnv) {
    const was = this.powered;
    this.powered = env.vcc >= 3.0;
    if (was && !this.powered) this.chip = new Ssd1306(); // losing power wipes the picture
  }

  load() {
    return this.chip.lit ? 250 : 5000; // about 20 mA lit, 1 mA idle
  }

  live(): DeviceLive {
    const snap = this.chip.snapshot();
    return {
      oled: { ...snap, lit: snap.lit && this.powered },
      extra: {
        Display: !this.powered ? "No power" : !this.onBus ? "Not on the I²C bus" : snap.lit ? "On" : snap.displayOn && !snap.pumpOn ? "Dark: charge pump is off" : "Off (waiting for the sketch)",
        "I²C address": `0x${this.address.toString(16).toUpperCase()}`,
        Bus: this.onBus ? "SDA to A4, SCL to A5" : "SDA and SCL are not wired to A4 and A5",
        Contrast: `${Math.round((snap.contrast / 255) * 100)} %`,
      },
    };
  }
}

/* ---------- DHT11 temperature and humidity sensor (one shared data wire) ---------- */

export class Dht11 extends Device {
  readonly inputs = [] as const;
  readonly drives = ["data"];
  private lowAt = -1;
  private busy = false;
  private last = "none yet";

  constructor(ctx: DeviceCtx) {
    super(ctx);
    this.outputs.data = true; // the module's own resistor holds the idle line high
  }

  line(pin: string, mode: PinMode) {
    if (pin !== "data") return;
    if (mode === "low") {
      this.lowAt = this.ctx.cycles();
      return;
    }
    if (this.lowAt < 0) return;
    const width = cyclesToUs(this.ctx.cycles() - this.lowAt);
    this.lowAt = -1;
    if (this.busy || !this.powered) return;
    // The sketch asks for a reading by holding the line low for at least 18 ms.
    if (width >= 17_000) this.answer();
    else if (width > 100) this.last = `start pulse too short (${(width / 1000).toFixed(1)} ms, needs 18)`;
  }

  private bytes(): number[] {
    const c = Math.min(50, Math.max(0, Number(this.props.celsius ?? 22)));
    const h = Math.min(90, Math.max(20, Number(this.props.humidity ?? 45)));
    const b = [Math.round(h), 0, Math.floor(c), Math.round((c % 1) * 10)];
    return [...b, b.reduce((x, y) => x + y, 0) & 0xff];
  }

  private answer() {
    this.busy = true;
    // 80 µs low and 80 µs high to say "I am here", then 40 bits: 50 µs low, and a high whose
    // length is the bit (27 µs for 0, 70 µs for 1). A last short low ends the message.
    const parts: [boolean, number][] = [[false, 80], [true, 80]];
    for (const byte of this.bytes()) for (let i = 7; i >= 0; i--) parts.push([false, 50], [true, (byte >> i) & 1 ? 70 : 27]);
    parts.push([false, 50]);
    let i = 0;
    const next = () => {
      if (i === parts.length) {
        this.ctx.drive("data", true);
        this.busy = false;
        const [h, , c, d] = this.bytes();
        this.last = `${c}.${d} °C, ${h} %`;
        return;
      }
      const [level, micro] = parts[i++];
      this.ctx.drive("data", level);
      this.ctx.schedule(us(micro), next);
    };
    this.ctx.schedule(us(40), next);
  }

  driver(pin: string, vcc: number) {
    if (!this.powered) return { v: 0, r: OPEN };
    return this.outputs[pin] ? { v: vcc, r: 4700 } : { v: 0, r: 50 };
  }

  step(env: DeviceEnv) {
    this.powered = env.vcc >= 3.0;
  }

  onChipReset() {
    this.lowAt = -1;
    this.busy = false;
    this.outputs.data = true;
  }

  load() {
    return this.busy ? 2000 : 33_000; // 2.5 mA while measuring, 0.15 mA idle
  }

  live(): DeviceLive {
    return {
      extra: {
        Temperature: `${Number(this.props.celsius ?? 22)} °C`,
        Humidity: `${Number(this.props.humidity ?? 45)} %`,
        "Last reading sent": this.last,
        State: !this.powered ? "No power (needs 3 to 5.5 V)" : this.busy ? "Answering" : "Ready",
      },
    };
  }
}

/* ---------- WS2812 light strip ("NeoPixel"), 8 lights ---------- */

export const PIXELS = 8;

export class NeoPixel extends Device {
  readonly inputs = ["din"] as const;
  private riseAt = -1;
  private fallAt = 0;
  private bits: number[] = [];
  private lit: [number, number, number][] = Array.from({ length: PIXELS }, () => [0, 0, 0]);
  private frames = 0;

  input(pin: string, level: boolean) {
    if (pin !== "din" || !this.powered) return;
    const now = this.ctx.cycles();
    if (level) {
      if (now - this.fallAt > us(50)) this.latch();
      this.riseAt = now;
      return;
    }
    if (this.riseAt < 0) return;
    // A bit is one high pulse: about 0.4 µs means 0, about 0.8 µs means 1.
    if (this.bits.length < PIXELS * 24) this.bits.push(cyclesToUs(now - this.riseAt) > 0.6 ? 1 : 0);
    this.riseAt = -1;
    this.fallAt = now;
  }

  /** The line rested low: show what arrived. Each light takes the first 24 bits and passes on the rest. */
  private latch() {
    const n = Math.floor(this.bits.length / 24);
    for (let i = 0; i < n; i++) {
      const byte = (at: number) => this.bits.slice(i * 24 + at, i * 24 + at + 8).reduce((a, b) => a * 2 + b, 0);
      this.lit[i] = [byte(8), byte(0), byte(16)]; // sent green first
    }
    if (n) this.frames++;
    this.bits = [];
  }

  step(env: DeviceEnv) {
    const was = this.powered;
    this.powered = env.vcc >= 3.5;
    if (was && !this.powered) {
      this.lit = this.lit.map(() => [0, 0, 0]);
      this.bits = [];
    }
    if (this.bits.length && this.riseAt < 0 && this.ctx.cycles() - this.fallAt > us(50)) this.latch();
  }

  onChipReset() {
    this.riseAt = -1;
    this.fallAt = 0;
    this.bits = [];
  }

  /** Each light draws about 1 mA, plus up to 20 mA per colour. */
  private get amps() {
    return this.lit.reduce((a, c) => a + 0.001 + ((c[0] + c[1] + c[2]) / 255) * 0.02, 0);
  }

  load() {
    return this.powered ? 5 / this.amps : 5000;
  }

  live(): DeviceLive {
    return {
      pixels: this.powered ? this.lit.map((c) => [...c] as [number, number, number]) : undefined,
      extra: {
        State: !this.powered ? "No power (needs 5 V)" : this.frames ? "Showing colours" : "Waiting for the sketch",
        "Lights on": this.powered ? String(this.lit.filter((c) => c.some(Boolean)).length) : "0",
        "Current drawn": this.powered ? `${Math.round(this.amps * 1000)} mA` : "0 mA",
      },
    };
  }
}

/* ---------- 74HC595 shift register ---------- */

const Q = ["qa", "qb", "qc", "qd", "qe", "qf", "qg", "qh"];

export class ShiftReg extends Device {
  readonly inputs = ["ser", "srclk", "rclk", "oe", "srclr"] as const;
  readonly drives = [...Q, "qhs"];
  private level: Record<string, boolean> = {};
  private shift = 0;
  private latched = 0;

  /** SRCLR is held low, so nothing can be shifted in. */
  get cleared() {
    return !this.level.srclr;
  }

  input(pin: string, level: boolean) {
    const was = !!this.level[pin];
    this.level[pin] = level;
    if (!this.powered || was === level) return;
    if (pin === "srclr" && !level) this.setShift(0);
    if (pin === "srclk" && level && !this.cleared) this.setShift(((this.shift << 1) | (this.level.ser ? 1 : 0)) & 0xff);
    if (pin === "rclk" && level) {
      this.latched = this.shift;
      this.show();
    }
    if (pin === "oe") this.show(true);
  }

  private setShift(v: number) {
    this.shift = v;
    // A cycle later, as in the real chip, so the next register in a chain samples the old bit.
    this.ctx.schedule(1, () => this.ctx.drive("qhs", !!(this.shift & 0x80)));
  }

  /** `all` after the outputs were switched off, when nobody heard of the changes. */
  private show(all = false) {
    Q.forEach((q, i) => {
      const on = !!((this.latched >> i) & 1);
      if (!this.level.oe && (all || this.outputs[q] !== on)) this.ctx.drive(q, on);
      this.outputs[q] = on;
    });
  }

  decides(pin: string) {
    return super.decides(pin) && (pin === "qhs" || !this.level.oe);
  }

  driver(pin: string, vcc: number) {
    return this.decides(pin) ? { v: this.outputs[pin] ? vcc : 0, r: 40 } : { v: 0, r: OPEN };
  }

  step(env: DeviceEnv) {
    const was = this.powered;
    this.powered = env.vcc >= 2.0;
    if (was && !this.powered) {
      this.shift = this.latched = 0;
      this.outputs = {};
    }
  }

  onChipReset() {
    this.ctx.drive("qhs", !!(this.shift & 0x80)); // the change may have been waiting on the old chip's clock
  }

  load() {
    return 5 / (0.0001 + Math.max(0, this.outAmps)); // what the outputs give out comes in through VCC
  }

  live(): DeviceLive {
    const bits = (v: number) => v.toString(2).padStart(8, "0");
    return {
      extra: {
        "Outputs QH to QA": !this.powered ? "–" : this.level.oe ? "Switched off (OE is high)" : bits(this.latched),
        "Waiting in the register": this.powered ? bits(this.shift) : "–",
        "Total output current": `${(this.outAmps * 1000).toFixed(1)} mA`,
        State: !this.powered ? "No power (needs 2 to 6 V)" : this.cleared ? "Held clear (SRCLR is low)" : "Ready",
      },
    };
  }
}

/* ---------- 4x4 matrix keypad ---------- */

/**
 * Only switches: a pressed key joins its row wire to its column wire. A sketch scans the columns
 * far faster than the circuit solver steps, so the levels are worked out here at once.
 */
export class Keypad extends Device {
  readonly inputs = [] as const;
  readonly drives = ["r1", "r2", "r3", "r4", "c1", "c2", "c3", "c4"];
  private modes: Record<string, PinMode> = {};
  private joined: [string, string][] = [];
  private held = "";
  powered = true;

  setHeld(keys: string[]) {
    const held = keys.join("");
    if (held === this.held) return;
    this.held = held;
    this.joined = keys.flatMap((k) => {
      const r = KEYPAD.findIndex((row) => row.includes(k));
      return r < 0 ? [] : [[`r${r + 1}`, `c${KEYPAD[r].indexOf(k) + 1}`] as [string, string]];
    });
    this.update();
  }

  line(pin: string, mode: PinMode) {
    this.modes[pin] = mode;
    this.update();
  }

  private update() {
    const group = new Map(this.drives.map((p) => [p, p]));
    for (const [r, c] of this.joined) {
      const from = group.get(c)!, to = group.get(r)!;
      if (from !== to) group.forEach((g, p) => g === from && group.set(p, to));
    }
    for (const pin of this.drives) {
      const mates = this.drives.filter((p) => group.get(p) === group.get(pin)).map((p) => this.modes[p]);
      const level = mates.includes("low") ? false : mates.includes("high") || mates.includes("pullup") ? true : undefined;
      if (level === undefined) continue; // nothing drives this wire here; the circuit decides
      if (this.outputs[pin] !== level) this.ctx.drive(pin, level);
    }
  }

  /** The keys are in the circuit too, which has the last word: a wire may also be pulled by something else. */
  decides() {
    return false;
  }

  driver() {
    return { v: 0, r: OPEN };
  }

  onChipReset() {
    this.modes = {};
    this.outputs = {};
  }

  load() {
    return OPEN;
  }

  live(): DeviceLive {
    return { extra: { "Keys held": this.held ? [...this.held].join(" ") : "none" } };
  }
}

/* ---------- DS3231 real-time clock (I²C) ---------- */

export class Rtc extends I2cDevice {
  private chip = new Ds3231(false);
  private made = "";

  get address() {
    return 0x68;
  }
  get slave(): I2cSlave {
    return this.chip;
  }

  step(env: DeviceEnv) {
    const start = String(this.props.start ?? "clock");
    if (start !== this.made) {
      this.made = start;
      this.chip = new Ds3231(start === "lost");
    }
    // The module's own coin cell keeps time whether or not the circuit has power.
    this.chip.advance(env.dt);
    this.powered = env.vcc >= 2.3;
  }

  load() {
    return 5000;
  }

  live(): DeviceLive {
    return {
      extra: {
        "Clock reads": this.chip.text(),
        "Time was lost": this.chip.lost ? "Yes: the sketch must set it" : this.made === "lost" ? "Yes, and the sketch has set it" : "No",
        "I²C address": "0x68",
        Bus: this.onBus ? "SDA to A4, SCL to A5" : "SDA and SCL are not wired to A4 and A5",
        State: this.powered ? "Ready" : "No power (needs 2.3 to 5.5 V)",
      },
    };
  }
}
