import { formatSI } from "../catalog";
import { regulatorModel } from "./active";
import { AnalogPart, type AnalogKind, type Probe, type Report } from "./part";
import { SupplyGuard } from "./supply";
import { TO220_BARE, TO220_SINK, Thermal } from "./thermal";

export const regulator: AnalogKind = {
  build({ part, n, add }) {
    const vin = n("in"), out = n("out"), gnd = n("gnd");
    add("reg", { k: "X", n: [vin, out, gnd], m: regulatorModel(5), part: part.id });
    // Every such chip conducts from ground to input if its supply is put on backwards.
    add("sub", { k: "D", a: gnd, b: vin, is: 1e-12, nvt: 0.03, part: part.id });
  },
  make: () => new Regulator(),
};

const perWatt = (p: Probe) => (p.part.props.sink === "yes" ? TO220_SINK : TO220_BARE);

class Regulator extends AnalogPart {
  private chip = new Thermal();
  private guard = new SupplyGuard();
  private off = false;

  step(p: Probe) {
    const vin = p.v("in") - p.v("gnd"), vout = p.v("out") - p.v("gnd");
    const iout = p.flow("reg", 1), iin = p.flow("reg", 0);
    const watts = vin * iin + vout * iout;
    this.note(p.dt, { i: -iout, watts });
    this.chip.step(watts, perWatt(p), p.dt);
    // Its thermal cut-out: off at 150 °C, back once it has cooled by 20.
    if (this.chip.celsius > 150) this.off = true;
    else if (this.chip.celsius < 130) this.off = false;
    p.mem("reg")[3] = this.off ? 1 : 0;
    return this.guard.step(vin, 35, p.dt);
  }

  report(p: Probe, burned?: string): Report {
    const id = p.part.id;
    const vin = p.v("in") - p.v("gnd"), vout = p.v("out") - p.v("gnd");
    const i = this.mean("i"), watts = Math.max(0, this.mean("watts"));
    const settles = Thermal.settles(watts, perWatt(p));
    const low = vin > 1 && vout < 4.85 && vin < 7.2;
    const state = burned ? "Destroyed" : this.off ? "Shut down: too hot" : vin < 1 ? "No input" : i > 1.6 ? "Limiting the current" : low ? "Input too low" : "Regulating";
    const live = {
      v: vout, i, p: watts, burned: !!burned,
      extra: {
        "Input voltage": formatSI(Math.abs(vin) < 5e-4 ? 0 : vin, "V"),
        "Output voltage": formatSI(Math.abs(vout) < 5e-4 ? 0 : vout, "V"),
        "Output current": formatSI(Math.abs(i) < 1e-6 ? 0 : i, "A"),
        State: state,
        Heat: `${formatSI(watts < 1e-6 ? 0 : watts, "W")}, chip at ${this.chip.celsius.toFixed(0)} °C`,
      },
    };
    const warnings: Report["warnings"] = [];
    if (burned) {
      warnings.push({
        id: `regburn-${id}`, level: "danger", part: id,
        title: burned === "over" ? "Regulator destroyed by too much voltage" : "Regulator connected backwards",
        why: burned === "over" ? "Its input went above 35 V, the most a 7805 survives." : "The supply was put on the wrong way round, so a large current ran through the chip from its ground pin to its input.",
        fix: "Fit a new one and check the legs: with the writing toward you they are input, ground, output.",
      });
      return { live, warnings };
    }
    if (this.off) {
      warnings.push({
        id: `regoff-${id}`, level: "danger", part: id, title: "The regulator has shut itself down",
        why: "Its chip reached 150 °C. It switches itself off to survive and comes back once it has cooled, so the output cuts in and out.",
        fix: "Draw less current, use a lower input voltage, or fit a heatsink.",
      });
    } else if (settles > 125) {
      const end = Math.round(settles / 10) * 10;
      warnings.push({
        id: `reghot-${id}`, level: "warn", part: id, title: "The regulator is getting hot",
        why: `It turns the spare ${formatSI(Math.max(0, vin - vout), "V")} into heat: ${formatSI(watts, "W")}. ${perWatt(p) === TO220_BARE ? "Without a heatsink" : "Even with its heatsink"} its chip heads for about ${end > 500 ? "500 °C or more" : `${end} °C`}, and at 150 °C it switches itself off.`,
        fix: "Draw less current, use a lower input voltage, or fit a heatsink.",
      });
    }
    if (!this.off && i > 1.6) {
      warnings.push({
        id: `reglimit-${id}`, level: "danger", part: id, title: "The regulator's output is overloaded",
        why: `It is giving ${formatSI(i, "A")}, which is as much as it lets through, and it is meant for 1.5 A at most. Its output has fallen to ${formatSI(vout, "V")}.`,
        fix: "Look for a short circuit between the output and ground, or use a lighter load.",
      });
    } else if (!this.off && low) {
      warnings.push({
        id: `reglow-${id}`, level: "warn", part: id, title: "The regulator's input is too low",
        why: `A 7805 can only lower a voltage, and it needs about 2 V to work with. With ${formatSI(vin, "V")} in, only ${formatSI(vout, "V")} comes out.`,
        fix: "Feed it at least 7 V, such as a 9 V battery.",
      });
    } else if (vin < 1) {
      warnings.push({
        id: `nopower-${id}`, level: "info", part: id, title: "The regulator has no input",
        why: "Nothing is feeding its input leg, so there is nothing for it to pass on.",
        fix: "Connect 7 to 35 V to the input and the supply's negative side to the middle leg.",
      });
    }
    return { live, warnings };
  }
}
