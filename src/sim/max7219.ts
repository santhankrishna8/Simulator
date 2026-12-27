/** An 8x8 LED matrix module: 64 LEDs and the MAX7219 chip that keeps them lit. */
import { Device, type DeviceEnv, type DeviceLive, type DeviceWarning } from "./devices";

/** Code B font of the chip's decoder (bit 6 is segment A, bit 0 is G): 0 to 9, -, E, H, L, P, blank. */
const CODE_B = [0x7e, 0x30, 0x6d, 0x79, 0x33, 0x5b, 0x5f, 0x70, 0x7f, 0x7b, 0x01, 0x4f, 0x37, 0x0e, 0x67, 0x00];
/** Current through one LED while its row has its turn, set by the module's 10 kΩ resistor. */
const PEAK_AMPS = 0.04;

export interface MatrixLive {
  /** Eight rows from the top; the highest bit is the left-hand LED. */
  rows: number[];
  /** Brightness 0..1. */
  level: number;
}

export class Matrix8x8 extends Device {
  readonly inputs = ["din", "cs", "clk"] as const;
  readonly drives = ["dout"];
  private level: Record<string, boolean> = {};
  private shift = 0;
  private vcc = 0;
  private digits = new Array<number>(8).fill(0);
  private decode = 0;
  private intensity = 0;
  private scan = 0;
  /** In shutdown, as the chip always is after power-up, all the LEDs are dark but the registers still work. */
  private awake = false;
  private test = false;
  private commands = 0;

  input(pin: string, level: boolean) {
    const was = !!this.level[pin];
    this.level[pin] = level;
    if (!this.powered || was === level) return;
    if (pin === "clk") {
      // Bits move in on a rising edge whatever CS is, and out to the next module on the falling one.
      if (level) this.shift = ((this.shift << 1) | (this.level.din ? 1 : 0)) & 0xffff;
      else if (this.outputs.dout !== !!(this.shift & 0x8000)) this.ctx.drive("dout", !!(this.shift & 0x8000));
    } else if (pin === "cs" && level) this.command((this.shift >> 8) & 15, this.shift & 0xff);
  }

  /** CS went high: the last 16 bits are a register number and its new value. */
  private command(reg: number, value: number) {
    this.commands++;
    if (reg >= 1 && reg <= 8) this.digits[reg - 1] = value;
    else if (reg === 9) this.decode = value;
    else if (reg === 10) this.intensity = value & 15;
    else if (reg === 11) this.scan = value & 7;
    else if (reg === 12) this.awake = !!(value & 1);
    else if (reg === 15) this.test = !!(value & 1);
  }

  private powerUp() {
    this.shift = this.decode = this.intensity = this.scan = this.commands = 0;
    this.digits.fill(0);
    this.awake = this.test = false;
    this.outputs = {};
  }

  private get rows(): number[] {
    if (!this.powered) return new Array(8).fill(0);
    if (this.test) return new Array(8).fill(0xff);
    return this.digits.map((d, i) => {
      if (!this.awake || i > this.scan) return 0;
      return (this.decode >> i) & 1 ? (d & 0x80) | CODE_B[d & 15] : d;
    });
  }

  /** Share of the time each lit LED is on: the rows take turns, and the intensity shortens each turn. */
  private get duty() {
    return this.test ? 31 / 32 / 8 : (2 * this.intensity + 1) / 32 / (this.scan + 1);
  }

  private get amps() {
    if (!this.powered) return 0.0001;
    const lit = this.rows.reduce((n, r) => n + r.toString(2).replace(/0/g, "").length, 0);
    return (this.awake || this.test ? 0.008 : 0.00015) + lit * PEAK_AMPS * this.duty;
  }

  step(env: DeviceEnv) {
    this.vcc = env.vcc;
    const was = this.powered;
    this.powered = env.vcc >= 4.0;
    if (was && !this.powered) this.powerUp();
  }

  driver(pin: string, vcc: number) {
    return { v: this.outputs[pin] ? vcc : 0, r: this.powered ? 50 : 1e9 };
  }

  load() {
    return Math.max(1, this.vcc) / this.amps;
  }

  warnings(): DeviceWarning[] {
    if (this.test) return [];
    if (!this.awake) {
      return [{
        key: "asleep", level: "info",
        title: "The LED matrix is asleep",
        why: this.commands
          ? "Its MAX7219 chip starts in shutdown and stays dark until the sketch wakes it."
          : "Its MAX7219 chip starts in shutdown, and no complete command has reached it yet. It acts on a command when CS goes from LOW to HIGH.",
        fix: this.commands ? "In setup(), send 1 to register 12 (shutdown), and 7 to register 11 (scan limit) to use all eight rows. If it does, check the DIN wire." : "Check DIN, CLK and CS against the pins in the sketch.",
      }];
    }
    if (this.scan < 7) {
      return [{
        key: "scan", level: "info",
        title: `Only ${this.scan + 1} of the matrix's 8 rows ${this.scan ? "are" : "is"} in use`,
        why: "The scan limit register says how many rows the chip lights in turn. It starts at a single row.",
        fix: "In setup(), send 7 to register 11 (scan limit).",
      }];
    }
    return [];
  }

  live(): DeviceLive {
    return {
      matrix: { rows: this.rows, level: Math.min(1, this.duty * 8) },
      extra: {
        "Brightness": this.test ? "Full (display test)" : `${this.intensity} of 15`,
        "Rows in use": String(this.scan + 1),
        "Digit decoding": this.decode ? "On for some rows" : "Off",
        "Current drawn": `${(this.amps * 1000).toFixed(this.amps < 0.01 ? 1 : 0)} mA`,
        "Commands received": String(this.commands),
        State: !this.powered ? "No power (needs 4 to 5.5 V)" : this.test ? "Display test: all on" : this.awake ? "Showing" : "Asleep (shutdown)",
      },
    };
  }
}
