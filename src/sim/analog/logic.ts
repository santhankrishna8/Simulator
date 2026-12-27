import { formatSI } from "../catalog";
import type { Warning } from "../engine";
import { FLOATS, GATE, gateModel } from "./active";
import { AnalogPart, type AnalogKind, type Probe, type Report } from "./part";
import { SupplyGuard } from "./supply";

export const LOGIC: Record<string, { chip: string; name: string; law: (a: boolean, b: boolean) => boolean }> = {
  nand: { chip: "74HC00", name: "NAND", law: (a, b) => !(a && b) },
  and: { chip: "74HC08", name: "AND", law: (a, b) => a && b },
  or: { chip: "74HC32", name: "OR", law: (a, b) => a || b },
  xor: { chip: "74HC86", name: "XOR", law: (a, b) => a !== b },
};
export const logicSpec = (fn: number | string) => LOGIC[String(fn)] ?? LOGIC.nand;

const GATES = ["1", "2", "3", "4"];

export const logic: AnalogKind = {
  build({ part, n, add }) {
    const m = gateModel(logicSpec(part.props.fn).law);
    for (const g of GATES) add(g, { k: "X", n: [n(`${g}a`), n(`${g}b`), n(`${g}y`), n("vcc"), n("gnd")], m, part: part.id });
    add("idle", { k: "R", a: n("vcc"), b: n("gnd"), r: 1e6, part: part.id });
    add("sub", { k: "D", a: n("gnd"), b: n("vcc"), is: 1e-12, nvt: 0.03, part: part.id });
  },
  make: () => new Logic(),
};

class Logic extends AnalogPart {
  private guard = new SupplyGuard();

  step(p: Probe) {
    const gnd = p.v("gnd"), supply = p.v("vcc") - gnd;
    const sums: Record<string, number> = {};
    // An open input picks up mains hum from the air, and the gate follows it.
    const hum = Math.sin(2 * Math.PI * 50 * p.time) > 0 ? FLOATS.high : FLOATS.low;
    for (const g of GATES) {
      sums[g] = -p.flow(g, 2);
      const mem = p.mem(g);
      for (const [pin, slot] of [["a", GATE.floatA], ["b", GATE.floatB]] as const) {
        mem[5 + slot] = p.driven(g + pin) ? FLOATS.no : hum;
        const v = (p.v(g + pin) - gnd) / supply;
        sums[g + pin] = v > 0.3 && v < 0.7 ? 1 : 0;
      }
    }
    this.note(p.dt, sums);
    return this.guard.step(supply, 7, p.dt);
  }

  report(p: Probe, burned?: string): Report {
    const id = p.part.id, spec = logicSpec(p.part.props.fn), gnd = p.v("gnd"), supply = p.v("vcc") - gnd;
    const on = !burned && supply >= 1.9;
    const extra: Record<string, string> = { Supply: burned ? "Destroyed" : on ? formatSI(supply, "V") : "Too low (needs 2 V)" };
    const floating: string[] = [], between: string[] = [], outside: string[] = [];
    let worst = 0, worstAt = "", total = 0;
    for (const g of GATES) {
      const pins = [`${g}a`, `${g}b`];
      if (![...pins, `${g}y`].some((x) => p.wired(x))) {
        extra[`Gate ${g}`] = "Not used";
        continue;
      }
      const mem = p.mem(g), a = mem[5 + GATE.a], b = mem[5 + GATE.b];
      extra[`Gate ${g}`] = on ? `${a} ${spec.name} ${b} = ${spec.law(!!a, !!b) ? 1 : 0}` : "Off";
      for (const pin of pins) {
        const v = p.v(pin) - gnd, name = pin.toUpperCase();
        // The inputs of a spare gate may be tied off without using its output, but not left half done.
        if (!p.driven(pin)) floating.push(name);
        else if (v > supply + 0.5 || v < -0.5) outside.push(name);
        else if (this.mean(pin) > 0.8) between.push(name);
      }
      const amps = Math.abs(this.mean(g));
      total += amps;
      if (amps > worst) [worst, worstAt] = [amps, `${g}Y`];
    }
    const warnings: Warning[] = [];
    const warn = (key: string, level: Warning["level"], title: string, why: string, fix: string) => warnings.push({ id: `${key}-${id}`, level, part: id, title, why, fix });
    const are = (l: string[]) => `${l.join(" and ")} ${l.length > 1 ? "are" : "is"}`;
    if (burned) {
      warn("lgburn", "danger", burned === "over" ? "Logic chip destroyed by too much voltage" : "Logic chip connected backwards",
        burned === "over" ? "More than 7 V reached its supply pins. 74HC chips are made for 2 to 6 V, so a 9 V battery kills them." : "Its supply was the wrong way round, so a large current ran straight through the chip.",
        "Fit a new one, with 5 V on VCC (top left, beside the notch) and ground on GND (bottom right).");
    } else if (!on) {
      warn("nopower", "info", "The logic chip has no power", `It sees ${formatSI(Math.max(0, supply), "V")} between VCC and GND and needs 2 to 6 V.`, "Connect VCC (top left, beside the notch) to 5 V and GND (bottom right) to ground.");
    } else {
      if (floating.length) warn("lgfloat", "warn", `Input ${are(floating)} floating`, "An open input is neither high nor low. It picks up hum from nearby mains wiring, so the output flickers.", "Connect it to a signal or to a supply rail. For a button, add a 10 kΩ resistor to ground.");
      if (between.length) warn("lgmid", "warn", `Input ${are(between)} neither high nor low`, "Its voltage is near half the supply. A real chip may read it either way, and wastes power while it stays there.", "Bring it below 30 % or above 70 % of the supply.");
      if (outside.length) warn("lgrange", "warn", `Input ${are(outside)} outside the supply`, "An input may not go more than 0.5 V beyond the chip's own supply, or it conducts through its protection diodes and can be damaged.", "Bring the signal down with a voltage divider.");
      if (worst > 0.025 || total > 0.05) warn("lgload", "warn", "The logic chip is overloaded", worst > 0.025 ? `Output ${worstAt} is carrying ${formatSI(worst, "A")}; 25 mA is the most it can take.` : `Its outputs carry ${formatSI(total, "A")} together; the whole chip is rated for 50 mA.`, "Use a larger resistor with the load, or let the output switch a transistor.");
    }
    return { live: { v: supply, i: total, p: 0, burned: !!burned, extra }, warnings };
  }
}
