/** Sensors and controls that a sketch reads. Most are analog or slow, so the circuit solver carries their signals. */
import { formatSI } from "./catalog";
import { Device, I2cDevice, type DeviceEnv, type DeviceLive, type Look, type Problem } from "./devices";
import { gravity, Mpu6050, rotation } from "./mpu6050";

/** Ohms of a pin that is not driving. */
const OPEN = 1e9;

/** A part's setting, kept within its range. */
const setting = (props: Record<string, number | string>, key: string, fallback: number, lo: number, hi: number) => {
  const n = Number(props[key] ?? fallback);
  return Math.min(hi, Math.max(lo, Number.isFinite(n) ? n : fallback));
};

/** With neither a resistor of its own nor the Uno's, an open switch leaves the pin floating. */
function floatingSwitch(name: string, pushed: boolean, look: Look): Problem | null {
  if (pushed || look.mode("sw") !== "input" || look.v("sw") > 1) return null;
  return {
    level: "info",
    title: `The ${name}'s switch needs a pull-up`,
    why: `When the ${name} is not pushed, nothing sets the voltage on SW. The pin floats and digitalRead() can give anything.`,
    fix: "Use INPUT_PULLUP instead of INPUT in pinMode() for the pin that SW goes to.",
  };
}

/* ---------- KY-023 joystick ---------- */

/** Its potentiometers and switch are ordinary circuit parts (see model.ts); this reports on them. */
export class Joystick extends Device {
  readonly inputs = [] as const;
  private volts = { x: 0, y: 0 };
  private vcc = 0;

  step(env: DeviceEnv) {
    this.powered = env.vcc >= 2.5;
    this.vcc = env.vcc;
    this.volts = { x: env.v("vrx"), y: env.v("vry") };
  }

  problem(look: Look): Problem | null {
    return floatingSwitch("joystick", this.pushed, look);
  }

  load() {
    return OPEN; // the two potentiometers are the whole load
  }

  live(): DeviceLive {
    const x = setting(this.props, "x", 0, -100, 100), y = setting(this.props, "y", 0, -100, 100);
    const way = [x && `${Math.abs(x)} % ${x < 0 ? "left" : "right"}`, y && `${Math.abs(y)} % ${y < 0 ? "up" : "down"}`].filter(Boolean).join(", ");
    const reading = (v: number) => (this.powered ? `${formatSI(Math.abs(v) < 5e-4 ? 0 : v, "V")}, ${Math.round((v / this.vcc) * 100)} % of the supply` : "–");
    return {
      extra: {
        Stick: way || "In the middle",
        VRx: reading(this.volts.x),
        VRy: reading(this.volts.y),
        "Push switch": this.pushed ? "Pushed: SW joined to GND" : "Open",
      },
    };
  }
}

/* ---------- KY-040 rotary encoder ---------- */

/** How long each quarter of a click lasts: a quick turn by hand, yet slow enough for a sketch that polls. */
const QUARTER_S = 0.006;
/** Whether [CLK, DT] are closed through one clockwise click. It rests with both open. */
const CLICK: [boolean, boolean][] = [[true, false], [true, true], [false, true], [false, false]];

export class Rotary extends Device {
  readonly inputs = [] as const;
  /** Clicks played out so far, and where the user has turned the knob to. */
  private at: number | null = null;
  private quarter = 0;
  private wait = 0;
  private way = 1;
  private start = 0;
  private closed: [boolean, boolean] = [false, false];

  step(env: DeviceEnv) {
    this.powered = env.vcc >= 2.5;
    const target = Math.round(Number(this.props.turns ?? 0)) || 0;
    if (this.at === null) this.at = this.start = target;
    this.wait -= env.dt;
    if (this.wait > 0 || (this.quarter === 0 && target === this.at)) return;
    if (this.quarter === 0) this.way = target > this.at ? 1 : -1;
    const [first, second] = CLICK[this.quarter];
    this.closed = this.way > 0 ? [first, second] : [second, first];
    this.wait = QUARTER_S;
    this.quarter = (this.quarter + 1) % 4;
    if (this.quarter === 0) this.at += this.way;
  }

  /** The contacts only ever pull down; the resistors in model.ts pull up. */
  driver(pin: string) {
    return { v: 0, r: this.closed[pin === "clk" ? 0 : 1] ? 1 : OPEN };
  }

  problem(look: Look): Problem | null {
    return floatingSwitch("knob", this.pushed, look);
  }

  load() {
    return OPEN;
  }

  live(): DeviceLive {
    const n = (this.at ?? 0) - this.start;
    const contact = (i: 0 | 1) => (this.closed[i] ? "Joined to GND" : "Open");
    return {
      extra: {
        Turned: n ? `${Math.abs(n)} click${Math.abs(n) === 1 ? "" : "s"} ${n > 0 ? "right" : "left"}` : "Not at all",
        "CLK contact": contact(0),
        "DT contact": contact(1),
        "Push switch": this.pushed ? "Pushed: SW joined to GND" : "Open",
      },
    };
  }
}

/* ---------- HC-SR501 motion sensor ---------- */

/** A real one takes up to a minute to settle after power-on. */
const WARM_UP_S = 2;
/** After the output drops, the chip ignores its sensor for this long. */
const BLOCK_S = 2.5;

export class Pir extends Device {
  readonly inputs = [] as const;
  private age = 0;
  private high = false;
  /** Seconds left of the hold time, or of the blind time after it. */
  private left = 0;

  /** Someone is moving: the setting says so, or the user is holding the dome. */
  private get motion() {
    return this.pushed || this.props.motion === "yes";
  }

  step(env: DeviceEnv) {
    this.powered = env.vcc >= 4.5;
    if (!this.powered) {
      this.age = this.left = 0;
      this.high = false;
      return;
    }
    this.age += env.dt;
    if (this.age < WARM_UP_S) return;
    const hold = setting(this.props, "hold", 3, 3, 300);
    this.left = Math.max(0, this.left - env.dt);
    if (this.high) {
      // At H, movement keeps starting the hold time again; at L it runs out regardless.
      if (this.motion && this.props.mode !== "L") this.left = hold;
      if (this.left > 0) return;
      this.high = false;
      this.left = BLOCK_S;
    } else if (this.motion && this.left === 0) {
      this.high = true;
      this.left = hold;
    }
  }

  driver() {
    // 3.3 V from the module's own regulator, through the chip's 1 kΩ output resistor.
    return this.powered ? { v: this.high ? 3.3 : 0, r: 1000 } : { v: 0, r: OPEN };
  }

  load() {
    return 77_000; // 65 µA
  }

  live(): DeviceLive {
    const warming = this.age < WARM_UP_S;
    const secs = `${Math.ceil(this.left)} s`;
    return {
      extra: {
        Sees: this.motion ? "Movement" : "Nothing moving",
        OUT: !this.powered ? "–" : this.high ? "HIGH (3.3 V)" : "LOW",
        "Goes LOW in": this.high ? secs : "–",
        State: !this.powered ? "No power (needs 4.5 to 20 V)" : warming ? "Warming up" : this.high ? "Triggered" : this.left > 0 ? `Ignoring movement for ${secs}` : "Ready",
      },
    };
  }
}

/* ---------- MPU-6050 accelerometer and gyroscope (I²C) ---------- */

/** Fastest the board turns after its sliders, in degrees a second: under the gyroscope's first full scale of 250. */
const TURN_DPS = 180;

export class Imu extends I2cDevice {
  private chip = new Mpu6050();
  private placed = false;
  private high = false;
  private ad0 = 0;

  get address() {
    return this.high ? 0x69 : 0x68;
  }
  get slave() {
    return this.chip;
  }

  step(env: DeviceEnv) {
    const was = this.powered;
    this.powered = env.vcc >= 3.0;
    const motion = this.chip.motion;
    if (was && !this.powered) this.chip = new Mpu6050(); // losing power puts it back to sleep
    this.chip.motion = motion;
    this.ad0 = env.v("ad0");
    this.high = this.ad0 > 1.65;

    motion.celsius = setting(this.props, "celsius", 25, -40, 85);
    // The board turns toward its sliders and slows as it arrives, so the gyroscope's rates add up to the change in angle.
    const ease = (from: number, to: number): [number, number] => {
      const left = to - from;
      if (!this.placed || Math.abs(left) < 0.01) return [to, 0];
      const rate = Math.min(TURN_DPS, Math.max(-TURN_DPS, left * 8));
      return [from + rate * env.dt, rate];
    };
    [motion.pitch, motion.pitchRate] = ease(motion.pitch, setting(this.props, "pitch", 0, -90, 90));
    [motion.roll, motion.rollRate] = ease(motion.roll, setting(this.props, "roll", 0, -180, 180));
    this.placed = true;
  }

  problem(): Problem | null {
    if (this.ad0 > 3.7) {
      return {
        level: "warn",
        title: "AD0 has too much voltage",
        why: `AD0 is at ${formatSI(this.ad0, "V")}. It goes straight to the chip, which runs on 3.3 V inside the module and can be damaged by more.`,
        fix: "Connect AD0 to the Uno's 3.3V pin instead, or leave it unconnected for address 0x68.",
      };
    }
    if (!this.chip.readAsleep) return null;
    return {
      level: "info",
      title: "The accelerometer is asleep",
      why: "The MPU-6050 starts in sleep mode to save power. Until a sketch wakes it, its measurements do not change.",
      fix: "In setup(), write 0 to register 0x6B: beginTransmission(0x68), write(0x6B), write(0), endTransmission().",
    };
  }

  load() {
    return this.chip.asleep ? 3500 : 950; // about 1.4 mA for the module's light, and 3.9 mA for the chip awake
  }

  live(): DeviceLive {
    const m = this.chip.motion;
    const three = (v: number[], digits: number) => v.map((n) => (Math.abs(n) < 0.5 * 10 ** -digits ? 0 : n).toFixed(digits)).join(", ");
    return {
      extra: {
        "Gravity X, Y, Z": `${three(gravity(m), 2)} g`,
        "Turning X, Y, Z": `${three(rotation(m), 0)} °/s`,
        "I²C address": `0x${this.address.toString(16)}`,
        Bus: this.onBus ? "SDA to A4, SCL to A5" : "SDA and SCL are not wired to A4 and A5",
        "Full scale": `±${this.chip.accelRange} g, ±${this.chip.gyroRange} °/s`,
        State: !this.powered ? "No power (needs 3 to 5 V)" : this.chip.asleep ? "Asleep" : "Measuring",
      },
    };
  }
}

/* ---------- Capacitive soil moisture sensor ---------- */

/** Output in dry air and in water: analogRead() of 520 and 260, the maker's own example figures. */
const DRY_V = 2.54;
const WET_V = 1.27;

export class Soil extends Device {
  readonly inputs = [] as const;
  private out = 0;

  private get moisture() {
    return setting(this.props, "moisture", 40, 0, 100);
  }

  step(env: DeviceEnv) {
    this.powered = env.vcc >= 3.0;
    this.out = env.v("aout");
  }

  driver() {
    // The module makes its own steady supply, so the output does not depend on VCC.
    return this.powered ? { v: DRY_V + ((WET_V - DRY_V) * this.moisture) / 100, r: 10_000 } : { v: 0, r: OPEN };
  }

  load() {
    return 1000; // about 5 mA
  }

  live(): DeviceLive {
    return {
      extra: {
        "Soil moisture": `${this.moisture} %`,
        AOUT: this.powered ? formatSI(this.out, "V") : "–",
        State: this.powered ? "Measuring" : "No power (needs 3.3 to 5.5 V)",
      },
    };
  }
}
