/** Sensors and controls that a sketch reads. Most are analog or slow, so the circuit solver carries their signals. */
import { formatSI } from "./catalog";
import { Device, type DeviceEnv, type DeviceLive, type Look, type Problem } from "./devices";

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
