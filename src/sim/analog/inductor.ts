import { formatSI } from "../catalog";
import { AnalogPart, type AnalogKind, type Probe, type Report } from "./part";

/** Typical small radial chokes: resistance of the winding, and the current at which the core saturates. */
export const INDUCTORS: Record<string, { ohms: number; amps: number }> = {
  "0.0001": { ohms: 0.15, amps: 1.5 },
  "0.001": { ohms: 1.3, amps: 0.5 },
  "0.01": { ohms: 13, amps: 0.15 },
  "0.1": { ohms: 90, amps: 0.06 },
};
export const inductorSpec = (henries: number | string) => INDUCTORS[String(henries)] ?? INDUCTORS["0.01"];

/** Like the relay's coil: an ideal inductor behind the resistance of its wire. */
export const inductor: AnalogKind = {
  build({ part, n, extra, add }) {
    const m = extra();
    add("r", { k: "R", a: n("a"), b: m, r: inductorSpec(part.props.henries).ohms, part: part.id });
    add("l", { k: "L", a: m, b: n("b"), l: Number(part.props.henries) || 0.01, part: part.id });
  },
  make: () => new Inductor(),
};

class Inductor extends AnalogPart {
  private heat = 0;

  step(p: Probe) {
    const i = p.i("l");
    const watts = i * i * inductorSpec(p.part.props.henries).ohms;
    this.note(p.dt, { i, watts });
    this.heat = watts > 1 ? this.heat + (watts - 1) * p.dt : Math.max(0, this.heat - 0.5 * p.dt);
    if (this.heat > 3) return "heat";
  }

  report(p: Probe, burned?: string): Report {
    const id = p.part.id, spec = inductorSpec(p.part.props.henries), henries = Number(p.part.props.henries);
    const v = p.v("a") - p.v("b"), i = this.mean("i"), watts = this.mean("watts"), amps = Math.abs(i);
    const live = {
      v, i, p: watts, burned: !!burned,
      extra: {
        "Voltage across": formatSI(Math.abs(v) < 5e-4 ? 0 : v, "V"),
        Current: formatSI(amps < 5e-7 ? 0 : i, "A"),
        "Energy stored": formatSI(0.5 * henries * i * i < 1e-9 ? 0 : 0.5 * henries * i * i, "J"),
        "Wire resistance": formatSI(spec.ohms, "Ω"),
      },
    };
    if (burned) {
      return { live, warnings: [{
        id: `indburn-${id}`, level: "danger", part: id, title: "Inductor burnt out",
        why: "To a steady current an inductor is only a length of thin wire. It carried far too much and overheated.",
        fix: "Fit a new one, with a resistor or another load in series.",
      }] };
    }
    if (amps > spec.amps) {
      return { live, warnings: [{
        id: `indhot-${id}`, level: "warn", part: id, title: "Inductor over its current rating",
        why: `${formatSI(amps, "A")} is flowing; a ${formatSI(henries, "H")} choke this size is good for about ${formatSI(spec.amps, "A")}. Beyond that its core saturates and it stops acting as an inductor.`,
        fix: "Add resistance in series, or use a smaller inductance, which is wound with thicker wire.",
      }] };
    }
    return { live, warnings: [] };
  }
}
