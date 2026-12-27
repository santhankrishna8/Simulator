import { CATALOG, type PartType } from "../catalog";
import type { Part } from "../model";
import { activeCurrents, currentOf, solve, type Elem, type SolveState } from "../solver";
import { Drive } from "./driven";
import { inductor } from "./inductor";
import { logic } from "./logic";
import type { AnalogKind, AnalogNet, AnalogPart, Kick, Probe, Report } from "./part";
import { TimedSolver, Timer, ne555 } from "./ne555";
import { nmos } from "./nmos";
import { opamp } from "./opamp";
import { regulator } from "./regulator";
import { zener } from "./zener";

/**
 * Electronic parts that are nothing but circuit: each brings its own piece of netlist, watches its
 * own currents and temperatures, and explains its own faults. The engine only passes them along.
 */

const KINDS: Partial<Record<PartType, AnalogKind>> = { zener, inductor, nmos, regulator, opamp, ne555, logic };

export const isAnalog = (type: PartType) => Object.hasOwn(KINDS, type);

/** Add the netlist of every such part. A destroyed one conducts nothing. */
export function buildAnalog(parts: Part[], burned: Set<string>, node: (id: string, pin: string) => number, extra: () => number, elems: Elem[]): AnalogNet[] {
  const nets: AnalogNet[] = [];
  for (const part of parts) {
    const kind = KINDS[part.type];
    if (!kind) continue;
    const net: AnalogNet = { part, pins: new Map(CATALOG[part.type].pins.map((p) => [p.id, node(part.id, p.id)])), el: new Map() };
    if (!burned.has(part.id)) {
      kind.build({
        part, extra,
        n: (pin) => net.pins.get(pin)!,
        add: (tag, e) => {
          net.el.set(tag, { e, idx: elems.length });
          elems.push(e);
        },
      });
    }
    nets.push(net);
  }
  return nets;
}

/** The part of a compiled circuit this module needs. */
export interface AnalogCircuit {
  nodeCount: number;
  elems: Elem[];
  analog: AnalogNet[];
}

export class AnalogBench {
  private parts = new Map<string, { type: PartType; it: AnalogPart }>();
  /** State of diodes, coils, capacitors and active parts, by "part:tag", from one frame to the next. */
  private kept = new Map<string, number | Float64Array>();
  private driveOf?: { c: AnalogCircuit; d: Drive };
  /** For a circuit with 555 timers. Made afresh each frame, as values may have changed. */
  private timed?: TimedSolver;
  private why = new Map<string, string>();

  clear() {
    this.parts.clear();
    this.kept.clear();
    this.why.clear();
  }

  /** A fresh part in place of a destroyed one. */
  replace(id: string) {
    this.parts.delete(id);
    this.why.delete(id);
    for (const k of [...this.kept.keys()]) if (k.startsWith(`${id}:`)) this.kept.delete(k);
  }

  /** At the start of a frame. */
  frame(c: AnalogCircuit) {
    const there = new Set(c.analog.map((a) => a.part.id));
    for (const id of [...this.parts.keys()]) if (!there.has(id)) this.replace(id);
    for (const { part } of c.analog) {
      if (this.parts.get(part.id)?.type !== part.type) {
        this.replace(part.id);
        this.parts.set(part.id, { type: part.type, it: KINDS[part.type]!.make() });
      }
      this.parts.get(part.id)!.it.frame();
    }
  }

  private each(c: AnalogCircuit, fn: (key: string, e: Elem, idx: number) => void) {
    for (const net of c.analog) net.el.forEach(({ e, idx }, tag) => fn(`${net.part.id}:${tag}`, e, idx));
  }

  /** Give a freshly compiled circuit the state the last one ended with. */
  load(c: AnalogCircuit, state: SolveState) {
    const timers = c.analog.flatMap((net) => {
      const it = this.parts.get(net.part.id)?.it;
      return it instanceof Timer && net.el.size ? [{ net, it }] : [];
    });
    this.timed = timers.length ? new TimedSolver(c, timers) : undefined;
    this.each(c, (key, e, idx) => {
      const was = this.kept.get(key);
      if (was === undefined) return;
      if (e.k === "D") state.vd[idx] = was as number;
      else if (e.k === "C") state.vc[idx] = was as number;
      else if (e.k === "L") state.il[idx] = was as number;
      else if (e.k === "X" && (was as Float64Array).length === state.mem[idx]!.length) state.mem[idx] = was as Float64Array;
    });
  }

  save(c: AnalogCircuit, state: SolveState) {
    this.each(c, (key, e, idx) => {
      if (e.k === "D") this.kept.set(key, state.vd[idx]);
      else if (e.k === "C") this.kept.set(key, state.vc[idx]);
      else if (e.k === "L") this.kept.set(key, state.il[idx]);
      else if (e.k === "X") this.kept.set(key, state.mem[idx]!);
    });
  }

  /** Worked out at most once a frame, and only if a part asks. */
  private drive(c: AnalogCircuit): Drive {
    if (this.driveOf?.c !== c) this.driveOf = { c, d: new Drive(c.elems) };
    return this.driveOf.d;
  }

  private probe(c: AnalogCircuit, net: AnalogNet, v: Float64Array, state: SolveState, dt: number, time: number): Probe {
    return {
      dt, time, part: net.part,
      v: (pin) => v[net.pins.get(pin)!] ?? 0,
      i: (tag) => {
        const x = net.el.get(tag);
        return x ? currentOf(x.e, x.idx, v, state, dt, 0) : 0;
      },
      flow: (tag, terminal) => {
        const x = net.el.get(tag);
        return x?.e.k === "X" ? activeCurrents(x.e, state.mem[x.idx]!)[terminal] : 0;
      },
      driven: (pin) => this.drive(c).driven(net.pins.get(pin)!),
      wired: (pin) => this.drive(c).wired(net.pins.get(pin)!, net.part.id),
      mem: (tag) => state.mem[net.el.get(tag)?.idx ?? -1] ?? NOTHING,
    };
  }

  /** Solve one step. */
  solve(c: AnalogCircuit, state: SolveState, dt: number, time: number): Float64Array {
    return this.timed ? this.timed.step(state, dt, time) : solve(c.nodeCount, c.elems, state, dt);
  }

  /** Inductors that lost their current in this step, added to the relays the engine has already found. */
  kicks(c: AnalogCircuit, v: Float64Array, state: SolveState, dt: number, out: Kick[]) {
    this.each(c, (key, e, idx) => {
      if (e.k !== "L") return;
      const before = Math.abs((this.kept.get(key) as number | undefined) ?? 0), now = state.il[idx];
      this.kept.set(key, now);
      // A diode across the coil keeps some of the current going, or (in a small coil, whose voltage
      // within one step stays under a diode's drop) cannot be told apart from a gap. Leave those be.
      if (before < 0.005 || Math.abs(now) > 0.2 * before || (before * e.l) / dt < 1.2) return;
      out.push({ top: Math.max(v[e.a], v[e.b]), joules: 0.5 * e.l * before * before, sure: true });
    });
  }

  /** After each solve. Returns true if something was destroyed, which changes the circuit. */
  step(c: AnalogCircuit, v: Float64Array, state: SolveState, dt: number, time: number, burned: Set<string>, kicks: Kick[]): boolean {
    let changed = false;
    for (const net of c.analog) {
      const id = net.part.id;
      if (burned.has(id)) continue;
      const it = this.parts.get(id)!.it, probe = this.probe(c, net, v, state, dt, time);
      let why = it.step(probe);
      if (it.kicked) for (const k of kicks) why ??= it.kicked(probe, k);
      if (!why) continue;
      burned.add(id);
      this.why.set(id, why);
      changed = true;
    }
    return changed;
  }

  report(c: AnalogCircuit, id: string, v: Float64Array, state: SolveState, dt: number, time: number): Report {
    const net = c.analog.find((a) => a.part.id === id)!;
    return this.parts.get(id)!.it.report(this.probe(c, net, v, state, dt, time), this.why.get(id));
  }
}

const NOTHING = new Float64Array(16);
