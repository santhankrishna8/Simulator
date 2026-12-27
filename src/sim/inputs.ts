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
    // With neither its own resistor nor the Uno's, the released switch leaves the pin floating.
    if (this.pushed || look.mode("sw") !== "input" || look.v("sw") > 1) return null;
    return {
      level: "info",
      title: "The joystick's switch needs a pull-up",
      why: "When the stick is not pushed, nothing sets the voltage on SW. The pin floats and digitalRead() can give anything.",
      fix: "Use INPUT_PULLUP instead of INPUT in pinMode() for the pin that SW goes to.",
    };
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
