import { factorSolve, makePlan, signature, type Plan } from "./sparse";

/**
 * Circuit solver: modified nodal analysis with Newton-Raphson for diodes and
 * backward-Euler companion models for capacitors.
 *
 * Node 0 is ground. Every source carries a series resistance, so sources are
 * stamped as Norton equivalents and the system stays a pure nodal matrix.
 */

export type Elem =
  /** Plain resistance between two nodes. */
  | { k: "R"; a: number; b: number; r: number; part?: string; tag?: string }
  /** Jumper wire, modelled as a very small resistance so its current is known. */
  | { k: "W"; a: number; b: number; wire: string }
  /** Voltage source `v` with series resistance `r`; `a` is the positive side. */
  | { k: "V"; a: number; b: number; v: number; r: number; part: string; pin?: string; dev?: string }
  /** Shockley diode from `a` (anode) to `b` (cathode). */
  | { k: "D"; a: number; b: number; is: number; nvt: number; part: string; tag?: string }
  /** Inductor; current flows from `a` to `b`. */
  | { k: "L"; a: number; b: number; l: number; part: string; tag?: string }
  /** NPN bipolar transistor (Ebers-Moll). `c`, `b` and `e` are collector, base and emitter nodes. */
  | { k: "Q"; c: number; b: number; e: number; is: number; bf: number; br: number; part: string }
  /**
   * Capacitor; `a` is the positive plate. If `gth`, the conductance of the circuit around it, is
   * known, each step follows the exact exponential instead of approximating it.
   */
  | { k: "C"; a: number; b: number; c: number; part: string; tag?: string; gth?: number }
  /** A part with a law of its own (MOSFET, op-amp, regulator, logic gate) between any number of nodes. */
  | { k: "X"; n: number[]; m: ActiveModel; part: string; tag?: string };

/** The law of an "X" element. Its memory is a small array that belongs to the element's state. */
export interface ActiveModel {
  /** Terminals whose voltage steers the part but which take no current, such as a gate. */
  sense: number[];
  /** Numbers of memory it needs after its terminal voltages. */
  memory: number;
  /** A new time step begins. */
  begin?(mem: Float64Array, dt: number): void;
  /** Move between separate states (rail or rail-to-rail, high or low) for these voltages. True if it moved. */
  settle?(v: Float64Array, mem: Float64Array): boolean;
  /** Current into each terminal, and its slopes: `g[t * terminals + u]` is how terminal t's current follows u's voltage. */
  eval(v: Float64Array, mem: Float64Array, i: Float64Array, g: Float64Array): void;
  /** The step is solved; remember what the next one needs. */
  end?(v: Float64Array, mem: Float64Array): void;
}

export const WIRE_OHMS = 0.02;
const GMIN = 1e-10;

export interface SolveState {
  /** Last diode junction voltage per element index (Newton starting point). For a transistor, the base-emitter voltage. */
  vd: Float64Array;
  /** A transistor's base-collector junction voltage. */
  vd2: Float64Array;
  /** Capacitor voltage per element index. */
  vc: Float64Array;
  /** Inductor current per element index. */
  il: Float64Array;
  /** For each "X" element: its terminal voltages, then its model's memory. */
  mem: (Float64Array | undefined)[];
  /** Newton passes the last solve took. */
  passes?: number;
  /** Solves that needed the slow, pivoting route. */
  dense?: number;
  /** How to solve this circuit's matrix quickly; filled in by the first solve. */
  plan?: Plan;
}

export function makeState(elems: Elem[]): SolveState {
  const n = elems.length;
  return {
    vd: new Float64Array(n), vd2: new Float64Array(n), vc: new Float64Array(n), il: new Float64Array(n),
    mem: elems.map((e) => (e.k === "X" ? new Float64Array(e.n.length + e.m.memory) : undefined)),
  };
}

const VT = 0.02585;

/** Collector and base currents (into the device) for given junction voltages. */
export function bjtCurrents(e: { is: number; bf: number; br: number }, vbe: number, vbc: number) {
  const fe = e.is * (Math.exp(Math.min(vbe / VT, 80)) - 1);
  const fc = e.is * (Math.exp(Math.min(vbc / VT, 80)) - 1);
  return { ic: fe - fc * (1 + 1 / e.br), ib: fe / e.bf + fc / e.br };
}

/** SPICE-style junction voltage limiting; keeps exp() from overflowing. */
function pnjlim(vnew: number, vold: number, vt: number, vcrit: number): number {
  if (vnew > vcrit && Math.abs(vnew - vold) > 2 * vt) {
    if (vold > 0) {
      const arg = 1 + (vnew - vold) / vt;
      vnew = arg > 0 ? vold + vt * Math.log(arg) : vcrit;
    } else {
      vnew = vt * Math.log(vnew / vt);
    }
  }
  return vnew;
}

/** What a capacitor looks like for one step: this conductance, in parallel with a current source. */
function capG(e: { c: number; gth?: number }, dt: number): number {
  const h = e.gth ? (dt * e.gth) / e.c : 0;
  return h > 1e-6 ? e.gth! / Math.expm1(Math.min(h, 50)) : e.c / dt;
}

/** Work space for one "X" element during a solve. */
interface Active {
  idx: number;
  e: Extract<Elem, { k: "X" }>;
  /** Terminal voltages the current linear law was taken at, and those of the newest solution. */
  at: Float64Array;
  now: Float64Array;
  mem: Float64Array;
  i: Float64Array;
  g: Float64Array;
}

/** Solve A x = b in place with partial pivoting. Returns false if singular. */
function gauss(A: Float64Array, b: Float64Array, n: number): boolean {
  for (let c = 0; c < n; c++) {
    let p = c;
    let best = Math.abs(A[c * n + c]);
    for (let r = c + 1; r < n; r++) {
      const m = Math.abs(A[r * n + c]);
      if (m > best) {
        best = m;
        p = r;
      }
    }
    if (best < 1e-18) return false;
    if (p !== c) {
      for (let k = c; k < n; k++) {
        const t = A[c * n + k];
        A[c * n + k] = A[p * n + k];
        A[p * n + k] = t;
      }
      const t = b[c];
      b[c] = b[p];
      b[p] = t;
    }
    const piv = A[c * n + c];
    for (let r = c + 1; r < n; r++) {
      const f = A[r * n + c] / piv;
      if (f === 0) continue;
      for (let k = c; k < n; k++) A[r * n + k] -= f * A[c * n + k];
      b[r] -= f * b[c];
    }
  }
  for (let r = n - 1; r >= 0; r--) {
    let s = b[r];
    for (let k = r + 1; k < n; k++) s -= A[r * n + k] * b[k];
    b[r] = s / A[r * n + r];
  }
  return true;
}

/**
 * Take an "X" element's law again at the newest voltages. True if the straight-line law it was
 * solved with already gave the right currents there.
 */
function relinearise(a: Active, v: Float64Array, iter: number): boolean {
  const { e, at, now, mem, i, g } = a, t = at.length;
  for (let k = 0; k < t; k++) now[k] = v[e.n[k]];
  const guess = new Float64Array(t);
  for (let r = 0; r < t; r++) {
    guess[r] = i[r];
    for (let u = 0; u < t; u++) guess[r] += g[r * t + u] * (now[u] - at[u]);
  }
  let good = !e.m.settle?.(now, mem);
  e.m.eval(now, mem, i, g);
  for (let r = 0; r < t; r++) if (!(Math.abs(i[r] - guess[r]) <= 1e-7 + 1e-3 * Math.abs(i[r]))) good = false;
  // Should Newton's method overshoot back and forth, take shorter steps.
  const step = good || iter < 12 ? 1 : iter < 40 ? 0.5 : 0.2;
  if (step === 1) at.set(now);
  else {
    for (let k = 0; k < t; k++) at[k] += step * (now[k] - at[k]);
    e.m.eval(at, mem, i, g);
  }
  return good;
}

/** Plans for the circuits solved most recently, newest first. */
const plans: { sig: Int32Array; plan: Plan }[] = [];

function planFor(nodeCount: number, elems: Elem[], state: SolveState): Plan {
  if (state.plan) return state.plan;
  const sig = signature(nodeCount, elems);
  let hit = plans.findIndex((p) => p.sig.length === sig.length && p.sig.every((x, i) => x === sig[i]));
  if (hit < 0) {
    plans.unshift({ sig, plan: makePlan(nodeCount, elems) });
    plans.length = Math.min(plans.length, 4);
    hit = 0;
  }
  return (state.plan = plans[hit].plan);
}

/** The slow, always-safe route: rebuild the full matrix and pivot. */
function solveDense(plan: Plan, A: Float64Array, x: Float64Array): boolean {
  const full = new Float64Array(plan.n * plan.n);
  for (let s = 0; s < plan.size; s++) full[plan.rows[s] * plan.n + plan.cols[s]] = A[s];
  return gauss(full, x, plan.n);
}

/**
 * Advance the circuit by `dt` seconds and return node voltages (index 0 = ground = 0 V).
 * `state` is updated in place, and belongs to this list of elements.
 */
export function solve(nodeCount: number, elems: Elem[], state: SolveState, dt: number): Float64Array {
  const n = nodeCount - 1; // unknowns exclude ground
  const v = new Float64Array(nodeCount);
  if (n <= 0) return v;

  const plan = planFor(nodeCount, elems, state);
  const { slots } = plan;
  const G0 = new Float64Array(plan.size + 1);
  const I0 = new Float64Array(n);

  /** Conductance `g` between an element's two nodes. */
  const stampG = (G: Float64Array, idx: number, g: number) => {
    const s = slots[idx];
    G[s[0]] += g;
    G[s[1]] += g;
    G[s[2]] -= g;
    G[s[3]] -= g;
  };
  /** Current `i` leaves node `a` and enters node `b` through the source. */
  const stampI = (I: Float64Array, a: number, b: number, i: number) => {
    if (a > 0) I[a - 1] -= i;
    if (b > 0) I[b - 1] += i;
  };

  for (let k = 0; k < n; k++) G0[plan.diag[k]] += GMIN;

  const diodes: number[] = [];
  const actives: Active[] = [];
  elems.forEach((e, idx) => {
    switch (e.k) {
      case "R":
        stampG(G0, idx, 1 / e.r);
        break;
      case "W":
        stampG(G0, idx, 1 / WIRE_OHMS);
        break;
      case "V":
        stampG(G0, idx, 1 / e.r);
        stampI(I0, e.b, e.a, e.v / e.r);
        break;
      case "C": {
        const g = capG(e, dt);
        stampG(G0, idx, g);
        stampI(I0, e.b, e.a, g * state.vc[idx]);
        break;
      }
      case "L": {
        const g = dt / e.l;
        stampG(G0, idx, g);
        stampI(I0, e.a, e.b, state.il[idx]);
        break;
      }
      case "D":
      case "Q":
        diodes.push(idx);
        break;
      case "X": {
        const t = e.n.length, mem = state.mem[idx]!;
        const own = mem.subarray(t);
        e.m.begin?.(own, dt);
        const x: Active = { idx, e, at: mem.slice(0, t), now: new Float64Array(t), mem: own, i: new Float64Array(t), g: new Float64Array(t * t) };
        e.m.settle?.(x.at, own);
        e.m.eval(x.at, own, x.i, x.g);
        actives.push(x);
        break;
      }
    }
  });

  const G = new Float64Array(plan.size + 1);
  const A = new Float64Array(plan.size + 1);
  const rhs = new Float64Array(n);
  const x = new Float64Array(n);
  const vd = diodes.map((idx) => state.vd[idx]);
  const vd2 = diodes.map((idx) => state.vd2[idx]);

  const maxIter = diodes.length || actives.length ? 80 : 1;
  for (let iter = 0; iter < maxIter; iter++) {
    G.set(G0);
    rhs.set(I0);
    diodes.forEach((idx, j) => {
      const e = elems[idx];
      if (e.k === "D") {
        const ex = Math.exp(Math.min(vd[j] / e.nvt, 80));
        const id = e.is * (ex - 1);
        const gd = (e.is / e.nvt) * ex + GMIN;
        stampG(G, idx, gd);
        stampI(rhs, e.a, e.b, id - gd * vd[j]);
      } else if (e.k === "Q") {
        const vbe = vd[j], vbc = vd2[j];
        const { ic, ib } = bjtCurrents(e, vbe, vbc);
        const gbe = (e.is / VT) * Math.exp(Math.min(vbe / VT, 80)) + GMIN;
        const gbc = (e.is / VT) * Math.exp(Math.min(vbc / VT, 80)) + GMIN;
        // Terminal currents (into the device) and their slopes against Vbe and Vbc.
        const rows = [
          { node: e.c, i: ic, jbe: gbe, jbc: -gbc * (1 + 1 / e.br) },
          { node: e.b, i: ib, jbe: gbe / e.bf, jbc: gbc / e.br },
          { node: e.e, i: -(ic + ib), jbe: -(gbe + gbe / e.bf), jbc: gbc },
        ];
        rows.forEach((r, k) => {
          // I = I0 + jbe (vb - ve - vbe0) + jbc (vb - vc - vbc0); columns are c, b, e.
          const s = slots[idx];
          G[s[k * 3]] -= r.jbc;
          G[s[k * 3 + 1]] += r.jbe + r.jbc;
          G[s[k * 3 + 2]] -= r.jbe;
          if (r.node > 0) rhs[r.node - 1] -= r.i - r.jbe * vbe - r.jbc * vbc;
        });
      }
    });
    for (const { idx, e, at, i, g } of actives) {
      const s = slots[idx], t = at.length;
      for (let r = 0; r < t; r++) {
        let i0 = i[r];
        for (let u = 0; u < t; u++) {
          G[s[r * t + u]] += g[r * t + u];
          i0 -= g[r * t + u] * at[u];
        }
        if (e.n[r] > 0) rhs[e.n[r] - 1] -= i0;
      }
    }
    A.set(G);
    x.set(rhs);
    if (!factorSolve(plan, A, x)) {
      x.set(rhs);
      state.dense = (state.dense ?? 0) + 1;
      if (!solveDense(plan, G, x)) break;
    }
    for (let k = 0; k < n; k++) v[k + 1] = x[k];

    let converged = true;
    diodes.forEach((idx, j) => {
      const e = elems[idx];
      if (e.k === "D") {
        const raw = v[e.a] - v[e.b];
        const vcrit = e.nvt * Math.log(e.nvt / (Math.SQRT2 * e.is));
        const lim = pnjlim(raw, vd[j], e.nvt, vcrit);
        if (Math.abs(lim - vd[j]) > 1e-6 + 1e-4 * Math.abs(lim)) converged = false;
        vd[j] = lim;
      } else if (e.k === "Q") {
        const vcrit = VT * Math.log(VT / (Math.SQRT2 * e.is));
        const be = pnjlim(v[e.b] - v[e.e], vd[j], VT, vcrit);
        const bc = pnjlim(v[e.b] - v[e.c], vd2[j], VT, vcrit);
        if (Math.abs(be - vd[j]) > 1e-6 + 1e-4 * Math.abs(be) || Math.abs(bc - vd2[j]) > 1e-6 + 1e-4 * Math.abs(bc)) converged = false;
        vd[j] = be;
        vd2[j] = bc;
      }
    });
    for (const a of actives) if (!relinearise(a, v, iter)) converged = false;
    state.passes = iter + 1;
    if (converged) break;
  }

  for (const { idx, e, now, mem } of actives) {
    if (!now.every(Number.isFinite)) continue;
    e.m.end?.(now, mem);
    state.mem[idx]!.set(now);
  }
  diodes.forEach((idx, j) => {
    state.vd[idx] = vd[j];
    state.vd2[idx] = vd2[j];
  });
  elems.forEach((e, idx) => {
    if (e.k === "C") state.vc[idx] = v[e.a] - v[e.b];
    else if (e.k === "L") state.il[idx] += (dt / e.l) * (v[e.a] - v[e.b]);
  });
  return v;
}

/** Current into each terminal of an "X" element, as last solved. */
export function activeCurrents(e: Extract<Elem, { k: "X" }>, mem: Float64Array): Float64Array {
  const t = e.n.length, i = new Float64Array(t);
  e.m.eval(mem.subarray(0, t), mem.subarray(t), i, new Float64Array(t * t));
  return i;
}

/** Current through an element, flowing from `a` to `b` inside the element. */
export function currentOf(e: Elem, idx: number, v: Float64Array, state: SolveState, dt: number, vcPrev: number): number {
  if (e.k === "X") return 0; // it has no single current; the part's own code reads what it needs
  if (e.k === "Q") return bjtCurrents(e, state.vd[idx], state.vd2[idx]).ic;
  const vab = v[e.a] - v[e.b];
  switch (e.k) {
    case "R":
      return vab / e.r;
    case "W":
      return vab / WIRE_OHMS;
    case "V":
      // Positive when the source is being charged; negative when it delivers.
      return (vab - e.v) / e.r;
    case "D":
      return e.is * (Math.exp(Math.min(state.vd[idx] / e.nvt, 80)) - 1);
    case "C":
      return (e.c / dt) * (vab - vcPrev);
    case "L":
      return state.il[idx];
  }
}
