/** Output parts with exact timing: the stepper motor and its driver board. */
import { Device, type DeviceEnv, type DeviceLive, type DeviceWarning } from "./devices";
import { CPU_HZ } from "./mcu";

/* ---------- 28BYJ-48 stepper motor on a ULN2003 driver board ---------- */

export const HALF_STEPS_PER_TURN = 4096;
/** The rotor needs this long for each half step, so a full step takes 1.9 ms: 526 a second, or 15.4 turns a minute. */
const HALF_STEP_S = 0.00095;
/** Further than this from the coils' pull, in half steps, the rotor has no useful torque: at 4 it is pulled both ways equally. */
const REACH = 3.5;
const COILS = ["in1", "in2", "in3", "in4"] as const;
const COIL_OHMS = 50;
/** What the ULN2003's Darlington transistors keep for themselves. */
const ULN_DROP = 0.9;

/** The same angle in half steps, moved into -4 up to 4 (one electrical cycle is 8 half steps). */
const wrap = (d: number) => {
  const m = ((d % 8) + 8) % 8;
  return m > 4 ? m - 8 : m;
};

/**
 * Where the coils pull the rotor, 0 to 8 half steps, or null if they pull nowhere. IN1 to IN4 sit a
 * quarter of a cycle apart, so opposite coils (1 and 3, 2 and 4) cancel each other out.
 */
export function coilPull(on: readonly boolean[]): number | null {
  const x = Number(on[0]) - Number(on[2]);
  const y = Number(on[1]) - Number(on[3]);
  if (!x && !y) return null;
  return ((Math.atan2(y, x) * 4) / Math.PI + 8) % 8;
}

export class Stepper extends Device {
  readonly inputs = COILS;
  private on = [false, false, false, false];
  /** Rotor position, and where the coils last asked it to be, in half steps from the start. Clockwise is positive. */
  private rotor = 0;
  private target = 0;
  private pull: number | null = null;
  /** The coils pull the rotor both ways equally, so it stays put until they change. */
  private undecided = false;
  /** It fell too far behind and now only buzzes, until the coils hold still long enough to catch it. */
  private stalled = false;
  private stallShown = 0;
  private fighting = 0;
  /** Seconds, and the chip's cycle count, at the last solver step; together they time every edge. */
  private time = 0;
  private cycle0 = 0;
  private movedTo = 0;
  private changedAt = 0;
  private rpm = 0;
  private vcc = 0;
  private glow = [0, 0, 0, 0];

  private now() {
    return this.time + Math.max(0, this.ctx.cycles() - this.cycle0) / CPU_HZ;
  }

  input(pin: string, level: boolean) {
    const k = COILS.indexOf(pin as (typeof COILS)[number]);
    if (k < 0 || this.on[k] === level) return;
    this.move(this.now());
    this.on[k] = level;
    this.aim();
  }

  /** The coils changed: work out where they want the rotor now. */
  private aim() {
    this.changedAt = this.movedTo;
    this.pull = this.powered ? coilPull(this.on) : null;
    if (this.pull === null) return;
    const change = wrap(this.pull - this.target);
    if (this.stalled || this.undecided || Math.abs(change) > REACH) {
      this.catch(this.pull);
      return;
    }
    this.target += change;
    if (Math.abs(this.target - this.rotor) > REACH) {
      this.stalled = true;
      this.stallShown = this.movedTo + 0.5;
    }
  }

  /** Forget the steps so far: the coils take hold of the rotor from wherever it is. */
  private catch(pull: number) {
    const gap = wrap(pull - this.rotor);
    this.undecided = Math.abs(gap) > REACH;
    this.target = this.undecided ? this.rotor : this.rotor + gap;
  }

  /** Let the rotor follow the coils up to time `t`. */
  private move(t: number) {
    const dt = t - this.movedTo;
    if (dt <= 0) return;
    this.movedTo = t;
    if (this.stalled && t - this.changedAt >= 2 * HALF_STEP_S) {
      this.stalled = false;
      if (this.pull !== null) this.catch(this.pull);
    }
    if (this.pull === null || this.stalled || this.undecided) return;
    const gap = this.target - this.rotor;
    const most = dt / HALF_STEP_S;
    this.rotor += Math.abs(gap) <= most ? gap : Math.sign(gap) * most;
  }

  step(env: DeviceEnv) {
    const before = this.rotor;
    this.time += env.dt;
    this.cycle0 = this.ctx.cycles();
    this.move(this.time);
    this.vcc = env.vcc;
    const powered = env.vcc >= 4.0;
    if (powered !== this.powered) {
      this.powered = powered;
      this.aim();
    }
    const [a, b, c, d] = this.on;
    const smooth = (was: number, is: number, seconds: number) => was + (is - was) * Math.min(1, env.dt / seconds);
    this.fighting = smooth(this.fighting, powered && ((a && c) || (b && d)) ? 1 : 0, 0.1);
    this.rpm = smooth(this.rpm, ((this.rotor - before) / HALF_STEPS_PER_TURN / env.dt) * 60, 0.05);
    this.on.forEach((on, k) => (this.glow[k] = smooth(this.glow[k], powered && on ? 1 : 0, 0.01)));
  }

  onChipReset() {
    this.cycle0 = 0;
  }

  private get amps() {
    const coils = this.on.filter(Boolean).length;
    // Each coil that is on, with about 3 mA for its light.
    return coils * (Math.max(0, this.vcc - ULN_DROP) / COIL_OHMS + 0.003);
  }

  load() {
    return this.amps > 0 ? this.vcc / this.amps : 100_000;
  }

  private get tooFast() {
    return this.stalled || this.time < this.stallShown;
  }

  warnings(): DeviceWarning[] {
    if (this.fighting > 0.25) {
      return [{
        key: "order", level: "warn",
        title: "The stepper's coils are working against each other",
        why: "IN1 and IN3 pull the rotor in opposite directions, and so do IN2 and IN4. With both of a pair on, the motor hums and gets warm but does not turn.",
        fix: "The Stepper library wants the pins in the order IN1, IN3, IN2, IN4. With IN1 to IN4 on pins 8 to 11, write Stepper motor(2048, 8, 10, 9, 11).",
      }];
    }
    if (this.tooFast) {
      return [{
        key: "fast", level: "warn",
        title: "The stepper motor is being stepped too fast",
        why: "Its rotor cannot keep up with the coils, so it stands still and buzzes. This motor manages about 500 full steps a second.",
        fix: "Use setSpeed(15) or less with 2048 steps a turn, or wait at least 2 ms after each full step.",
      }];
    }
    if (this.vcc > 7) {
      return [{
        key: "volts", level: "warn",
        title: "Too much voltage for the stepper motor",
        why: `It is getting ${this.vcc.toFixed(1)} V. This is the 5 V version: more voltage drives more current through its coils, and they overheat.`,
        fix: "Power the driver board from 5 V.",
      }];
    }
    return [];
  }

  live(): DeviceLive {
    const deg = (this.rotor / HALF_STEPS_PER_TURN) * 360;
    const rpm = Math.abs(this.rpm) < 0.05 ? 0 : this.rpm;
    const coils = COILS.filter((_, k) => this.on[k]).map((c) => c.toUpperCase());
    return {
      deg,
      channels: Object.fromEntries(COILS.map((c, k) => [c, this.glow[k]])),
      extra: {
        "Shaft turned": `${deg.toFixed(1)}°`,
        "Full steps from the start": String(Math.round(this.rotor / 2)),
        Speed: `${Math.abs(rpm).toFixed(1)} turns a minute`,
        "Coils on": coils.length ? coils.join(", ") : "none",
        "Coil current": `${Math.round(this.powered ? this.amps * 1000 : 0)} mA`,
        State: !this.powered ? "No power (needs 5 V)"
          : this.fighting > 0.25 ? "Humming: opposite coils are on together"
          : this.tooFast ? "Stalled: stepped too fast"
          : rpm ? `Turning ${rpm > 0 ? "clockwise" : "anticlockwise"}`
          : coils.length ? "Holding still" : "Coils off",
      },
    };
  }
}
