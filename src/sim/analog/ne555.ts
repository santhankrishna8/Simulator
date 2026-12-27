import { formatSI } from "../catalog";
import type { Warning } from "../engine";
import { solve, type Elem, type SolveState } from "../solver";
import { AnalogPart, type AnalogKind, type AnalogNet, type Probe, type Report } from "./part";
import { SupplyGuard } from "./supply";

const OFF = 1e9;

/**
 * An NE555 from its real pieces: the divider of three 5 kΩ resistors, two comparators and a
 * flip-flop (in `solveTimed`), an output that pulls up through two junctions or down through a
 * transistor, and the discharge transistor.
 */
export const ne555: AnalogKind = {
  build({ part, n, extra, add }) {
    const id = part.id, vcc = n("vcc"), gnd = n("gnd"), out = n("out"), third = extra(), m = extra();
    add("ra", { k: "R", a: vcc, b: n("ctrl"), r: 5000, part: id });
    add("rb", { k: "R", a: n("ctrl"), b: third, r: 5000, part: id });
    add("rc", { k: "R", a: third, b: gnd, r: 5000, part: id });
    add("hi", { k: "R", a: vcc, b: m, r: OFF, part: id });
    add("drop", { k: "D", a: m, b: out, is: 0.01 / Math.exp(1.25 / 0.06), nvt: 0.06, part: id });
    add("lo", { k: "R", a: out, b: gnd, r: OFF, part: id });
    add("dis", { k: "R", a: n("dis"), b: gnd, r: OFF, part: id });
    add("rst", { k: "R", a: vcc, b: n("reset"), r: 47_000, part: id }); // left open, RESET reads high
    add("idle", { k: "R", a: vcc, b: gnd, r: 1700, part: id }); // about 3 mA at 5 V
    add("sub", { k: "D", a: gnd, b: vcc, is: 1e-12, nvt: 0.03, part: id });
  },
  make: () => new Timer(),
};

/** Why the flip-flop should change, and which pin's voltage reached which level. */
interface Crossing {
  to: boolean;
  pin: string;
  level: number;
}

export class Timer extends AnalogPart {
  private on = false;
  private high = false;
  private guard = new SupplyGuard();
  private rises: number[] = [];
  private fell = 0;
  /** It wanted to change more often within one step than is worked out. */
  rushed = false;

  frame() {
    super.frame();
    this.rushed = false;
  }

  /** Set the output and discharge transistors to match the flip-flop. */
  drive(net: AnalogNet) {
    const set = (tag: string, r: number) => { (net.el.get(tag)!.e as Extract<Elem, { k: "R" }>).r = r; };
    set("hi", this.on && this.high ? 5 : OFF);
    set("lo", this.on && !this.high ? 12 : OFF);
    set("dis", this.on && !this.high ? 15 : OFF);
  }

  /** What the comparators make of these voltages. RESET beats TRIG, and TRIG beats THR. */
  look(net: AnalogNet, v: Float64Array): Crossing | undefined {
    const at = (pin: string) => v[net.pins.get(pin)!];
    const gnd = at("gnd"), rb = net.el.get("rb")!.e as Extract<Elem, { k: "R" }>;
    if (!this.on) return;
    let want: Crossing | undefined;
    if (at("reset") - gnd < 0.7) want = { to: false, pin: "reset", level: gnd + 0.7 };
    else if (at("trig") < v[rb.b]) want = { to: true, pin: "trig", level: v[rb.b] };
    else if (at("thr") > at("ctrl")) want = { to: false, pin: "thr", level: at("ctrl") };
    if (want && want.to !== this.high) return want;
  }

  flip(to: boolean, time: number) {
    this.high = to;
    if (to) this.rises = [...this.rises.slice(-1), time];
    else this.fell = time;
  }
  state = () => (this.on ? (this.high ? "h" : "l") : "-");

  step(p: Probe) {
    const supply = p.v("vcc") - p.v("gnd");
    this.on = supply > (this.on ? 3 : 3.5);
    if (!this.on) {
      this.high = false;
      this.rises = [];
    }
    this.note(p.dt, { out: p.i("drop") - p.i("lo"), dis: p.i("dis") });
    return this.guard.step(supply, 18, p.dt);
  }

  report(p: Probe, burned?: string): Report {
    const id = p.part.id, gnd = p.v("gnd"), supply = p.v("vcc") - gnd, out = p.v("out") - gnd;
    const amps = this.mean("out");
    const period = this.rises.length === 2 ? this.rises[1] - this.rises[0] : 0;
    const running = this.on && period > 0 && p.time - this.rises[1] < 2 * period + 0.05;
    const hz = 1 / period;
    const duty = this.fell > this.rises[1] ? (this.fell - this.rises[1]) / period : (this.fell - this.rises[0]) / period;
    const live = {
      v: out, i: amps, p: 0, burned: !!burned,
      extra: {
        Supply: burned ? "Destroyed" : this.on ? formatSI(supply, "V") : "Too low (needs 4.5 V)",
        Output: this.on ? `${this.high ? "High" : "Low"}, ${formatSI(Math.abs(out) < 5e-4 ? 0 : out, "V")}` : "Off",
        "Output current": formatSI(Math.abs(amps) < 1e-6 ? 0 : amps, "A"),
        "Discharge pin": this.on && !this.high ? "Joined to ground" : "Open",
        Frequency: running ? formatSI(hz, "Hz") : "–",
        "Time high": running && duty > 0 && duty < 1 ? `${(duty * 100).toFixed(0)} %` : "–",
      },
    };
    const warnings: Warning[] = [];
    const warn = (key: string, level: Warning["level"], title: string, why: string, fix: string) => warnings.push({ id: `${key}-${id}`, level, part: id, title, why, fix });
    if (burned) {
      warn("tmburn", "danger", burned === "over" ? "555 destroyed by too much voltage" : "555 connected backwards",
        burned === "over" ? "More than 18 V reached its supply pins." : "Its supply was the wrong way round, so a large current ran straight through the chip.",
        "Fit a new one: pin 8 (top left, beside the notch) goes to +, and pin 1 below it to ground.");
      return { live, warnings };
    }
    if (supply < 4.4) {
      warn("nopower", supply > 1 ? "warn" : "info", supply > 1 ? "The 555's supply is too low" : "The 555 has no power", `It sees ${formatSI(Math.max(0, supply), "V")} between VCC and GND and needs 4.5 to 16 V.`, "Connect VCC (top left, beside the notch) to 5 or 9 V and GND to ground.");
      return { live, warnings };
    }
    const floating = [["trig", "TRIG"], ["thr", "THR"]].filter(([pin]) => !p.driven(pin)).map(([, t]) => t);
    if (floating.length) warn("tmfloat", "warn", `${floating.join(" and ")} ${floating.length > 1 ? "are" : "is"} floating`, "Nothing sets the voltage of this input, so a real 555 would trigger at random or never.", "For a blinker, join TRIG and THR to the timing capacitor. For a single pulse, hold TRIG high with 10 kΩ and join THR to the capacitor.");
    if (!p.wired("reset")) warn("tmreset", "info", "RESET is not connected", "It usually reads as high, but electrical noise can reset a real chip through an open pin.", "Connect RESET to VCC.");
    if (Math.abs(amps) > 0.2 || this.mean("dis") > 0.2) warn("tmload", "warn", "The 555 is overloaded", `Its ${Math.abs(amps) > 0.2 ? "output" : "discharge pin"} is carrying ${formatSI(Math.abs(amps) > 0.2 ? Math.abs(amps) : this.mean("dis"), "A")}, and 200 mA is the most it can take.`, Math.abs(amps) > 0.2 ? "Use a lighter load, or let the output switch a transistor." : "Put at least 1 kΩ between the discharge pin and the supply.");
    if (this.rushed) warn("tmfast", "info", "Too fast to simulate exactly", "This 555 changes over many times within one 0.2 ms step of the simulator, so its frequency reads too low.", "Use larger timing resistors or a larger capacitor.");
    return { live, warnings };
  }
}

const copy = (s: SolveState) => ({ vd: s.vd.slice(), vd2: s.vd2.slice(), vc: s.vc.slice(), il: s.il.slice(), mem: s.mem.map((m) => m?.slice()) });
function restore(s: SolveState, was: ReturnType<typeof copy>) {
  s.vd.set(was.vd);
  s.vd2.set(was.vd2);
  s.vc.set(was.vc);
  s.il.set(was.il);
  was.mem.forEach((m, i) => m && s.mem[i]!.set(m));
}

type Cap = { e: Extract<Elem, { k: "C" }>; idx: number };
/** Changes of a 555 worked out within one step before giving up: enough for 20 kHz. */
const MOST = 10;

/**
 * Solve one step of a circuit with 555 timers. A 555's whole purpose is when it changes over, so the
 * step is cut at the exact moment a timing capacitor reaches a threshold, and that capacitor
 * follows its true exponential. Timing then does not depend on the length of the step.
 */
export class TimedSolver {
  private caps = new Map<AnalogNet, Cap[]>();
  private known = new Map<string, number>();

  constructor(private c: { nodeCount: number; elems: Elem[] }, private timers: { net: AnalogNet; it: Timer }[]) {
    // Capacitors joined to TRIG or THR by nothing but wire.
    for (const { net } of timers) {
      const near = new Set([net.pins.get("trig")!, net.pins.get("thr")!]);
      for (let grew = true; grew;) {
        grew = false;
        for (const e of c.elems) {
          if (e.k !== "W" || near.has(e.a) === near.has(e.b)) continue;
          const n = near.has(e.a) ? e.b : e.a;
          if (n === 0) continue;
          near.add(n);
          grew = true;
        }
      }
      near.delete(0);
      this.caps.set(net, c.elems.flatMap((e, idx) => (e.k === "C" && near.has(e.a) !== near.has(e.b) ? [{ e, idx }] : [])));
    }
  }

  /** The conductance each timing capacitor sees, measured by nudging it. Kept until the frame ends. */
  private measure(state: SolveState, dt: number) {
    const key = this.timers.map((t) => t.it.state()).join("");
    for (const cap of new Set([...this.caps.values()].flat())) {
      const name = `${key}:${cap.idx}`;
      if (!this.known.has(name)) {
        const was = copy(state), { e, idx } = cap;
        const after = (nudge: number) => {
          state.vc[idx] = was.vc[idx] + nudge;
          solve(this.c.nodeCount, this.c.elems, state, dt);
          const v = state.vc[idx];
          restore(state, was);
          return v;
        };
        e.gth = undefined;
        const kept = (after(0.5) - after(0)) / 0.5;
        this.known.set(name, kept > 0 && kept < 1 ? (e.c / dt) * (1 / kept - 1) : 0);
      }
      cap.e.gth = this.known.get(name)! || undefined;
    }
  }

  /** How far into a step of length `dt` a pin reached its level. 0 if no capacitor set the pace. */
  private when(net: AnalogNet, x: Crossing, before: Float64Array, state: SolveState, v: Float64Array, dt: number): number {
    const pin = net.pins.get(x.pin)!;
    for (const { e, idx } of x.pin === "reset" ? [] : this.caps.get(net)!) {
      const v0 = before[idx], v1 = state.vc[idx];
      // The pin moves with its end of the capacitor.
      const end = Math.abs(v[e.a] - v[pin]) < Math.abs(v[e.b] - v[pin]) ? 1 : -1;
      const goal = v1 + end * (x.level - v[pin]);
      if ((goal - v0) * (v1 - v0) <= 0) return 0;
      const h = (dt * (e.gth ?? 0)) / e.c;
      if (h < 1e-6) return dt * Math.min(1, (goal - v0) / (v1 - v0));
      const end1 = v0 + (v1 - v0) / -Math.expm1(-h); // where the exponential is heading
      return Math.min(dt, (Math.log((v0 - end1) / (goal - end1)) * dt) / h);
    }
    return 0;
  }

  step(state: SolveState, dt: number, time: number): Float64Array {
    let left = dt;
    for (let k = 0; ; k++) {
      for (const { net, it } of this.timers) it.drive(net);
      this.measure(state, dt);
      const was = copy(state);
      const v = solve(this.c.nodeCount, this.c.elems, state, left);
      let first = Infinity;
      const due = this.timers.flatMap(({ net, it }) => {
        const x = it.look(net, v);
        if (!x) return [];
        const t = this.when(net, x, was.vc, state, v, left);
        first = Math.min(first, t);
        return [{ it, x, t }];
      });
      if (!due.length) return v;
      const now = time + dt - left;
      if (k >= MOST) {
        for (const d of due) {
          d.it.rushed = true;
          d.it.flip(d.x.to, now + first);
        }
        return v;
      }
      for (const d of due) if (d.t <= first + 1e-9) d.it.flip(d.x.to, now + first);
      if (first >= left * 0.999) return v; // right at the end: the change shows in the next step
      restore(state, was);
      if (first > dt * 1e-4) {
        solve(this.c.nodeCount, this.c.elems, state, first);
        left -= first;
      }
    }
  }
}
