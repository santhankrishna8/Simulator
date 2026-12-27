import { formatSI } from "../catalog";
import { AnalogPart, type AnalogKind, type Probe, type Report } from "./part";

const VT = 0.02585;

/**
 * The 1N4728A, 1N4733A and 1N4739A: 1 W each. `v` is the voltage at the test current `at`, and the
 * slope there is `knee / at + rs`, the datasheet's 10, 7 and 5 Ω.
 */
export const ZENERS: Record<string, { name: string; v: number; at: number; knee: number; rs: number }> = {
  "3.3": { name: "1N4728A", v: 3.3, at: 0.076, knee: 0.2, rs: 7.4 },
  "5.1": { name: "1N4733A", v: 5.1, at: 0.049, knee: 0.1, rs: 5 },
  "9.1": { name: "1N4739A", v: 9.1, at: 0.028, knee: 0.05, rs: 3.2 },
};
export const zenerSpec = (volts: number | string) => ZENERS[String(volts)] ?? ZENERS["5.1"];

export const zener: AnalogKind = {
  build({ part, n, extra, add }) {
    const z = zenerSpec(part.props.volts);
    const a = n("anode"), k = n("cathode");
    // Forwards it is an ordinary silicon diode.
    const nvt = 1.8 * VT, f = extra();
    add("fwd", { k: "D", a, b: f, is: 0.2 / Math.exp((0.85 - 0.02) / nvt), nvt, part: part.id });
    add("rf", { k: "R", a: f, b: k, r: 0.1, part: part.id });
    // Backwards it conducts once the breakdown voltage is reached: a second diode that has to
    // push against a voltage source.
    const drop = z.v - z.rs * z.at;
    const is = Math.max(1e-9, z.at / Math.exp(drop / z.knee));
    const own = z.knee * Math.log(z.at / is);
    const m = extra();
    add("rev", { k: "D", a: k, b: m, is, nvt: z.knee, part: part.id });
    add("vz", { k: "V", a: m, b: a, v: drop - own, r: z.rs, part: part.id });
  },
  make: () => new Zener(),
};

class Zener extends AnalogPart {
  private heat = 0;

  step(p: Probe) {
    const i = p.i("rev") - p.i("fwd");
    const watts = (p.v("cathode") - p.v("anode")) * i;
    this.note(p.dt, { i, watts });
    this.heat = watts > 1 ? this.heat + (watts - 1) * p.dt : Math.max(0, this.heat - 0.5 * p.dt);
    if (this.heat > 1.5) return "heat";
  }

  report(p: Probe, burned?: string): Report {
    const id = p.part.id, z = zenerSpec(p.part.props.volts);
    const v = p.v("cathode") - p.v("anode"), i = this.mean("i"), watts = this.mean("watts");
    const forward = i < -0.0005;
    const live = {
      v, i, p: watts, burned: !!burned,
      extra: {
        "Voltage across (stripe side +)": formatSI(Math.abs(v) < 5e-4 ? 0 : v, "V"),
        Current: formatSI(Math.abs(i) < 5e-7 ? 0 : Math.abs(i), "A"),
        Power: formatSI(watts < 1e-6 ? 0 : watts, "W"),
        State: burned ? "Burnt out" : forward ? "Conducting forwards" : i > 0.001 ? "Holding its voltage" : i > 2e-5 ? "Only just conducting" : "Off",
      },
    };
    if (burned) {
      return { live, warnings: [{
        id: `zburn-${id}`, level: "danger", part: id, title: "Zener diode burnt out",
        why: "It was made to give off far more than its 1 W as heat. A zener only holds its voltage if something else limits the current.",
        fix: "Fit a new one, with a resistor between it and the supply.",
      }] };
    }
    if (watts > 1) {
      return { live, warnings: [{
        id: `zhot-${id}`, level: "warn", part: id, title: "Zener diode overheating",
        why: `It is giving off ${formatSI(watts, "W")} (${formatSI(Math.abs(v), "V")} × ${formatSI(Math.abs(i), "A")}) and is rated for 1 W.`,
        fix: "Use a larger series resistor, so less current reaches it.",
      }] };
    }
    if (forward) {
      return { live, warnings: [{
        id: `zfwd-${id}`, level: "info", part: id, title: "Zener diode is in forwards",
        why: `Current is entering at the anode, so it acts as an ordinary diode and drops ${formatSI(Math.abs(v), "V")} instead of ${z.v} V.`,
        fix: "Turn it round, so that the stripe faces the positive side.",
      }] };
    }
    return { live, warnings: [] };
  }
}
