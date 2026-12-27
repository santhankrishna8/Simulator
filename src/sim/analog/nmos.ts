import { formatSI } from "../catalog";
import { nmosModel } from "./active";
import { AnalogPart, type AnalogKind, type Kick, type Probe, type Report } from "./part";
import { TO220_BARE, Thermal } from "./thermal";

const VT = 0.02585;

/**
 * An IRLZ44N: threshold about 1.8 V; 25 mΩ with 5 V on the gate, 17 mΩ with 10 V. Half of that is
 * a fixed resistance and half the channel, which the gate opens.
 */
const VTH = 1.8, K = 25, OHMS = 0.0125;
const BREAKDOWN = 55;

export const nmos: AnalogKind = {
  build({ part, n, extra, add }) {
    const id = part.id, g = n("g"), s = n("s"), d = extra();
    add("rd", { k: "R", a: n("d"), b: d, r: OHMS, part: id });
    add("ch", { k: "X", n: [d, g, s], m: nmosModel(VTH, K), part: id });
    // The gate is a small capacitor: it holds its charge if nothing drives it.
    add("cg", { k: "C", a: g, b: s, c: 1.7e-9, part: id });
    // The body diode built into every power MOSFET, and its breakdown at 55 V.
    add("body", { k: "D", a: s, b: d, is: 1 / Math.exp(0.75 / (1.2 * VT)), nvt: 1.2 * VT, part: id });
    const m = extra();
    add("av", { k: "D", a: d, b: m, is: 1e-12, nvt: 2 * VT, part: id });
    add("vb", { k: "V", a: m, b: s, v: BREAKDOWN - 1.2, r: 0.1, part: id });
  },
  make: () => new Nmos(),
};

class Nmos extends AnalogPart {
  private chip = new Thermal();
  private overGate = 0;
  private lastKick = -Infinity;

  step(p: Probe) {
    const i = p.i("rd"), vds = p.v("d") - p.v("s"), vgs = p.v("g") - p.v("s");
    this.note(p.dt, { i, watts: vds * i, on: vgs > VTH ? 1 : 0 });
    this.chip.step(vds * i, TO220_BARE, p.dt);
    this.overGate = Math.abs(vgs) > 16 ? this.overGate + p.dt : 0;
    if (this.overGate > 0.002) return "gate";
    if (this.chip.celsius > 175) return "heat";
  }

  /** A coil without a diode: the MOSFET itself breaks down at 55 V and soaks up the coil's energy. */
  kicked(p: Probe, k: Kick) {
    const vds = p.v("d") - p.v("s");
    if (Math.abs(p.v("d") - k.top) > 2 || vds < (k.sure ? 1 : 15)) return;
    this.lastKick = p.time;
    if (k.joules > 0.21) return "spike";
  }

  report(p: Probe, burned?: string): Report {
    const id = p.part.id;
    const vds = p.v("d") - p.v("s"), vgs = p.v("g") - p.v("s");
    const i = this.mean("i"), watts = Math.max(0, this.mean("watts"));
    const settles = Thermal.settles(watts, TO220_BARE);
    const on = this.mean("on");
    const state = burned ? "Destroyed" : on > 0.02 && on < 0.98 ? `Switching, on ${Math.round(on * 100)} % of the time` : i < -0.001 ? "Conducting backwards" : vgs < VTH - 0.3 ? "Off" : vds < 0.2 || vds < (vgs - VTH) / 4 ? "Fully on" : "Partly on";
    const live = {
      v: vds, i, p: watts, burned: !!burned,
      extra: {
        "Drain current": formatSI(Math.abs(i) < 1e-6 ? 0 : i, "A"),
        "Drain-source": formatSI(Math.abs(vds) < 5e-5 ? 0 : vds, "V"),
        "Gate-source": formatSI(Math.abs(vgs) < 5e-4 ? 0 : vgs, "V"),
        State: state,
        Heat: `${formatSI(watts < 1e-6 ? 0 : watts, "W")}, chip at ${this.chip.celsius.toFixed(0)} °C`,
      },
    };
    const warnings: Report["warnings"] = [];
    if (burned) {
      warnings.push({
        id: `mburn-${id}`, level: "danger", part: id,
        title: burned === "gate" ? "MOSFET gate destroyed" : burned === "spike" ? "MOSFET destroyed by a voltage spike" : "MOSFET overheated",
        why: burned === "gate"
          ? "More than 16 V was put between gate and source, which breaks through the thin glass layer that insulates the gate."
          : burned === "spike"
            ? "A coil that was switched off dumped more energy into it than it can take."
            : "Its chip passed 175 °C. A half-open MOSFET drops voltage and carries current at the same time, and all of that becomes heat.",
        fix: burned === "gate"
          ? "Fit a new one and drive its gate with 5 to 10 V."
          : burned === "spike"
            ? "Fit a new one, and a diode across the coil with its stripe toward the positive side."
            : "Fit a new one, and give the gate a full 5 V when it should be on and 0 V when it should be off.",
      });
      return { live, warnings };
    }
    if (!p.driven("g")) {
      warnings.push({
        id: `mfloat-${id}`, level: "warn", part: id, title: "The MOSFET's gate is floating",
        why: "Nothing sets its voltage. The gate holds whatever charge it last had, so the MOSFET may stay on, half on or off, and a real one reacts even to your hand nearby.",
        fix: "Connect the gate to a pin or a switch, and add a 10 kΩ resistor from gate to source so that it rests at off.",
      });
    }
    if (p.time - this.lastKick < 2) {
      warnings.push({
        id: `mkick-${id}`, level: "warn", part: id, title: "Voltage spike from a coil",
        why: "When the MOSFET switched off, the coil drove its drain up to the 55 V where it breaks down. It survives small spikes, but each one stresses it.",
        fix: "Put a diode across the coil, stripe toward the positive side.",
      });
    }
    if (settles > 150) {
      warnings.push({
        id: `mhot-${id}`, level: "warn", part: id, title: "MOSFET is getting hot",
        why: `It is giving off ${formatSI(watts, "W")}. Without a heatsink its chip heads for about ${Math.min(999, Math.round(settles / 10) * 10)} °C, and it fails at 175 °C.`,
        fix: "Give the gate at least 4.5 V so it opens fully, or fit a heatsink.",
      });
    } else if (i < -0.05) {
      warnings.push({
        id: `mback-${id}`, level: "info", part: id, title: "Current is flowing backwards through the MOSFET",
        why: "Its source is above its drain, so its built-in diode conducts whatever the gate does. The MOSFET cannot switch this off.",
        fix: "Swap drain and source: the load goes to the drain, and the source goes to ground.",
      });
    }
    return { live, warnings };
  }
}
