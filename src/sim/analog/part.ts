import type { PartLive, Warning } from "../engine";
import type { Part } from "../model";
import type { Elem } from "../solver";

/** What a part's netlist code is given. */
export interface Netlist {
  part: Part;
  /** Node of one of its pins. */
  n(pin: string): number;
  /** A new internal node. */
  extra(): number;
  /** Add an element. The tag names it within the part, so that its state survives from frame to frame. */
  add(tag: string, e: Elem): void;
}

/** A part's place in the compiled circuit. */
export interface AnalogNet {
  part: Part;
  pins: Map<string, number>;
  el: Map<string, { e: Elem; idx: number }>;
}

/** One solved step (or, for a report, the latest one) seen from a part. */
export interface Probe {
  dt: number;
  /** Seconds of circuit time since the start. */
  time: number;
  /** Voltage at a pin, against the circuit's ground. */
  v(pin: string): number;
  /** Current through one of its elements, from `a` to `b`. */
  i(tag: string): number;
  /** Current into one terminal of an "X" element, counted from 0. */
  flow(tag: string, terminal: number): number;
  /** Whether anything in the circuit sets this pin's voltage. */
  driven(pin: string): boolean;
  /** Whether anything else is connected to this pin at all. */
  wired(pin: string): boolean;
  /** Voltage at each terminal of an "X" element, then its model's memory. */
  mem(tag: string): Float64Array;
  part: Part;
}

/** A coil whose current has just lost its path. */
export interface Kick {
  /** Voltage at the end of the coil that shot up. */
  top: number;
  /** Energy it let go of. */
  joules: number;
  /** Known to be an open circuit, however small the solver's time step makes the voltage look. */
  sure?: boolean;
}

export interface Report {
  live: PartLive;
  warnings: Warning[];
}

/** One such part on the bench: what it remembers while the simulation runs. */
export abstract class AnalogPart {
  /** Averages since the frame began, by name. */
  private sums = new Map<string, number>();
  private span = 0;

  /** After each solved step. A returned text is why the part has just been destroyed. */
  abstract step(p: Probe): string | void;
  /** A coil has let go somewhere in the circuit. A returned text means it destroyed the part. */
  kicked?(p: Probe, k: Kick): string | void;
  abstract report(p: Probe, burned: string | undefined): Report;

  /** A new frame: forget the averages. */
  frame() {
    this.sums.clear();
    this.span = 0;
  }
  protected note(dt: number, values: Record<string, number>) {
    this.span += dt;
    for (const k in values) this.sums.set(k, (this.sums.get(k) ?? 0) + values[k] * dt);
  }
  protected mean(name: string): number {
    return this.span ? (this.sums.get(name) ?? 0) / this.span : 0;
  }
}

export interface AnalogKind {
  build(b: Netlist): void;
  make(): AnalogPart;
}
