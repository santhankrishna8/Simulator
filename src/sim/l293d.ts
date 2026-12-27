/** The L293D motor driver: what is inside the chip, as circuit elements, and its thermal behaviour. */
import { Device, type DeviceEnv, type DeviceLive, type DeviceWarning } from "./devices";
import type { Elem } from "./solver";

type R = Extract<Elem, { k: "R" }>;
type D = Extract<Elem, { k: "D" }>;

const OUTPUTS = [1, 2, 3, 4] as const;
const OPEN = 1e9;
/**
 * Each side of an output is a Darlington transistor: about a diode drop that is always lost, plus
 * a little resistance. The datasheet gives 1.4 V lost at the top and 1.2 V at the bottom at 600 mA.
 */
const HIGH_SIDE = { volts: 0.95, ohms: 0.7 };
const LOW_SIDE = { volts: 0.75, ohms: 0.6 };
const NVT = 1.8 * 0.02585;

/** A junction that drops `volts` at 100 mA. */
const junction = (a: number, b: number, volts: number, part: string, tag: string): D => ({ k: "D", a, b, is: 0.1 / Math.exp(volts / NVT), nvt: NVT, part, tag });

/** The four half-bridges, each with the two clamp diodes that give a motor's or coil's current a way out. */
export function l293dElems(part: string, node: (pin: string) => number, extra: () => number): { elems: Elem[]; switches: Map<string, R> } {
  const elems: Elem[] = [];
  const switches = new Map<string, R>();
  const vs = node("vcc2"), gnd = node("gnd1");
  for (const n of OUTPUTS) {
    const y = node(`y${n}`), top = extra(), bottom = extra();
    const up: R = { k: "R", a: vs, b: top, r: OPEN, part, tag: `h${n}` };
    const down: R = { k: "R", a: bottom, b: gnd, r: OPEN, part, tag: `l${n}` };
    switches.set(`h${n}`, up);
    switches.set(`l${n}`, down);
    elems.push(up, down, junction(top, y, HIGH_SIDE.volts, part, `dh${n}`), junction(y, bottom, LOW_SIDE.volts, part, `dl${n}`));
    elems.push(junction(gnd, y, 1.2, part, `cl${n}`), junction(y, vs, 1.2, part, `ch${n}`));
  }
  return { elems, switches };
}

const AMBIENT = 25;
/** Degrees the chip warms for each watt, and how quickly. */
const HEATING = 60;
const WARM_UP_S = 2;
const TOO_HOT = 150;
const COOL_AGAIN = 120;
const RATED_AMPS = 0.6;

export class L293d extends Device {
  readonly inputs = ["en1", "en2", "a1", "a2", "a3", "a4"] as const;
  private level: Record<string, boolean> = {};
  private temp = AMBIENT;
  private shut = false;
  private amps: number[] = [0, 0, 0, 0];
  private motorV = 0;
  private everEnabled = false;

  input(pin: string, level: boolean) {
    this.level[pin] = level;
  }

  private enabled(n: number) {
    return this.powered && !this.shut && !!this.level[n <= 2 ? "en1" : "en2"];
  }

  ohms(name: string) {
    const n = Number(name[1]), high = name[0] === "h";
    if (!this.enabled(n) || !!this.level[`a${n}`] !== high) return OPEN;
    return high ? HIGH_SIDE.ohms : LOW_SIDE.ohms;
  }

  step(env: DeviceEnv) {
    this.powered = env.vcc >= 4.5;
    this.motorV = env.v("vcc2");
    let watts = env.vcc * (env.vcc / this.load());
    OUTPUTS.forEach((n, k) => {
      const up = env.amps(`h${n}`), down = env.amps(`l${n}`), y = env.v(`y${n}`);
      watts += Math.max(0, up * (this.motorV - y)) + Math.max(0, down * y);
      this.amps[k] += (Math.max(up, down) - this.amps[k]) * Math.min(1, env.dt / 0.05);
    });
    const settles = AMBIENT + watts * HEATING;
    this.temp += (settles - this.temp) * Math.min(1, env.dt / WARM_UP_S);
    if (this.temp > TOO_HOT) this.shut = true;
    else if (this.temp < COOL_AGAIN) this.shut = false;
    this.everEnabled ||= !!this.level.en1 || !!this.level.en2;
  }

  load() {
    // The logic side: about 8 mA idle and 24 mA with outputs switched on.
    return 5 / (this.level.en1 || this.level.en2 ? 0.024 : 0.008);
  }

  warnings(): DeviceWarning[] {
    const most = Math.max(...this.amps);
    if (this.shut) {
      return [{
        key: "hot", level: "danger",
        title: "The motor driver has overheated and switched itself off",
        why: `Its chip reached ${TOO_HOT} °C. It comes back when it has cooled, then overheats again if nothing changes. Too much current through an output, or a short circuit, does this.`,
        fix: "Look for an output wired straight to a supply or to another output. For a bigger motor, use a bigger driver.",
      }];
    }
    if (most > RATED_AMPS) {
      return [{
        key: "amps", level: "warn",
        title: "The motor driver is over its current limit",
        why: `One output is carrying ${Math.round(most * 1000)} mA. An L293D output is rated for 600 mA, with short peaks of 1.2 A. A motor draws most when it starts, or when it is reversed while still spinning.`,
        fix: "Change speed gradually, let the motor stop before reversing it, or use a lower motor supply or a bigger driver.",
      }];
    }
    if (this.motorV < 2) {
      return [{
        key: "nomotor", level: "warn",
        title: "The motor driver has no motor supply",
        why: "VCC1 only runs the chip's logic. The current for the motor comes in through VCC2, and nothing is supplying it.",
        fix: "Connect the motor battery's + to VCC2 (pin 8) and its − to the same ground as the chip and the Arduino.",
      }];
    }
    if (!this.everEnabled) {
      return [{
        key: "enable", level: "info",
        title: "The motor driver's outputs are switched off",
        why: "Outputs 1 and 2 work only while EN1,2 is high, and outputs 3 and 4 only while EN3,4 is high. Both have been low since the start.",
        fix: "Connect the enable pin to a PWM pin to set the speed, or to 5 V for full speed.",
      }];
    }
    return [];
  }

  live(): DeviceLive {
    const out = (n: number) => (!this.enabled(n) ? "off" : this.level[`a${n}`] ? "HIGH" : "LOW");
    const most = Math.max(...this.amps);
    return {
      extra: {
        "Outputs 1 and 2": `${out(1)}, ${out(2)}`,
        "Outputs 3 and 4": `${out(3)}, ${out(4)}`,
        "Motor supply (VCC2)": `${Math.max(0, this.motorV).toFixed(2)} V`,
        "Largest output current": `${(most * 1000).toFixed(0)} mA`,
        "Chip temperature": `${this.temp.toFixed(0)} °C`,
        State: !this.powered ? "No power (VCC1 needs 5 V)" : this.shut ? "Too hot: switched off" : "Ready",
      },
    };
  }
}
