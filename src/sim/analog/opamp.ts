import { formatSI } from "../catalog";
import type { Warning } from "../engine";
import { OPAMP, opampModel } from "./active";
import { AnalogPart, type AnalogKind, type Probe, type Report } from "./part";
import { SupplyGuard } from "./supply";

const AMPS = ["a", "b"] as const;

/** An MCP6002: two op-amps that share a supply of 1.8 to 6 V. */
export const opamp: AnalogKind = {
  build({ part, n, add }) {
    const vdd = n("vdd"), vss = n("vss");
    for (const c of AMPS) add(c, { k: "X", n: [n(`in${c}p`), n(`in${c}n`), n(`out${c}`), vdd, vss], m: opampModel(), part: part.id });
    add("idle", { k: "R", a: vdd, b: vss, r: 25_000, part: part.id }); // 100 µA for each amplifier
    add("sub", { k: "D", a: vss, b: vdd, is: 1e-12, nvt: 0.03, part: part.id });
  },
  make: () => new Opamp(),
};

class Opamp extends AnalogPart {
  private guard = new SupplyGuard();

  step(p: Probe) {
    this.note(p.dt, { a: -p.flow("a", 2), b: -p.flow("b", 2) });
    return this.guard.step(p.v("vdd") - p.v("vss"), 7, p.dt);
  }

  report(p: Probe, burned?: string): Report {
    const id = p.part.id, vss = p.v("vss"), supply = p.v("vdd") - vss;
    const on = !burned && supply >= 1.75;
    const extra: Record<string, string> = { Supply: burned ? "Destroyed" : on ? formatSI(supply, "V") : "Too low (needs 1.8 V)" };
    const warnings: Warning[] = [];
    const warn = (key: string, level: Warning["level"], title: string, why: string, fix: string) => warnings.push({ id: `${key}-${id}`, level, part: id, title, why, fix });
    const floating: string[] = [], outside: string[] = [];
    for (const c of AMPS) {
      const C = c.toUpperCase(), out = p.v(`out${c}`) - vss;
      const used = p.wired(`in${c}p`) || p.wired(`in${c}n`) || p.wired(`out${c}`);
      if (!used) {
        extra[`Amplifier ${C}`] = "Not used";
        continue;
      }
      const stage = p.mem(c)[5 + OPAMP.stage];
      extra[`Output ${C}`] = on ? `${formatSI(Math.abs(out) < 5e-4 ? 0 : out, "V")}${stage > 0 ? ", at the top" : stage < 0 ? ", at the bottom" : ""}` : "Off";
      if (!on) continue;
      extra[`Between inputs ${C}`] = formatSI(Math.abs(p.v(`in${c}p`) - p.v(`in${c}n`)) < 5e-6 ? 0 : p.v(`in${c}p`) - p.v(`in${c}n`), "V");
      for (const [pin, sign] of [[`in${c}p`, "+"], [`in${c}n`, "−"]]) {
        if (!p.driven(pin)) floating.push(`IN${C}${sign}`);
        const v = p.v(pin) - vss;
        if (v > supply + 0.3 || v < -0.3) outside.push(`IN${C}${sign}`);
      }
      if (Math.abs(this.mean(c)) > 0.018) {
        warn(`oaload${c}`, "warn", `Op-amp output ${C} is overloaded`, `It is ${this.mean(c) > 0 ? "giving" : "taking in"} ${formatSI(Math.abs(this.mean(c)), "A")}. This op-amp cannot manage more than about 20 mA, so its output no longer reaches the voltage it should.`, "Use a larger resistor with the load, or let the op-amp drive a transistor.");
      }
    }
    if (burned) {
      warn("oaburn", "danger", burned === "over" ? "Op-amp destroyed by too much voltage" : "Op-amp connected backwards",
        burned === "over" ? "More than 7 V reached its supply pins. It is made for 1.8 to 6 V, so a 9 V battery kills it." : "Its supply was the wrong way round, so a large current ran straight through the chip.",
        "Fit a new one, with 5 V or less on VDD and ground on VSS.");
    } else if (!on) {
      warn("nopower", "info", "Op-amp has no power", `It sees ${formatSI(Math.max(0, supply), "V")} between VDD and VSS and needs 1.8 to 6 V.`, "Connect VDD (the pin beside the notch, top left) to 5 V and VSS to ground.");
    }
    if (floating.length) warn("oafloat", "warn", `${floating.join(" and ")} ${floating.length > 1 ? "are" : "is"} floating`, "An op-amp input takes no current, so with nothing connected its voltage is anybody's guess, and so is the output.", "Connect it to a signal, to ground, or for a follower, connect IN− to the output.");
    if (outside.length) warn("oarange", "warn", `${outside.join(" and ")} ${outside.length > 1 ? "are" : "is"} outside the supply`, "An input may only go from 0.3 V below VSS to 0.3 V above VDD. Further out, a real chip starts to conduct through its protection diodes and can be damaged.", "Bring the signal down with a voltage divider, or raise the op-amp's supply (to 6 V at most).");
    return { live: { v: p.v("outa") - vss, i: this.mean("a"), p: 0, burned: !!burned, extra }, warnings };
  }
}
