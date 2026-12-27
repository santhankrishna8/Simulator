import type { Elem } from "./solver";

/**
 * A plan for solving one circuit's nodal matrix without touching its zeros.
 *
 * Circuits are sparse: a node usually meets two or three others. Eliminating nodes in
 * minimum-degree order keeps it that way, so a step costs roughly the number of parts instead of
 * the cube of the number of nodes. The order depends only on what is joined to what, so a plan is
 * reused until the wiring changes.
 */
export interface Plan {
  n: number;
  /** Where each element lands. Two-terminal parts use aa, bb, ab, ba; a transistor all nine pairs of c, b, e, and an "X" part every pair of its nodes. */
  slots: Int32Array[];
  /** Number of stored values. One extra "trash" slot at this index absorbs everything touching ground. */
  size: number;
  /** Diagonal slot of each unknown (0-based). */
  diag: Int32Array;
  /** Unknowns in elimination order. */
  order: Int32Array;
  /** For the k-th eliminated unknown: the unknowns still to come that it is joined to. */
  later: Int32Array[];
  /** Slots of (i, k) and (k, i) for every i in `later[k]`. */
  below: Int32Array[];
  right: Int32Array[];
  /** Slots of (i, j) for every pair in `later[k]`, row by row. */
  update: Int32Array[];
  /** Row and column of each slot, to rebuild the full matrix if pivoting turns out to be needed. */
  rows: Int32Array;
  cols: Int32Array;
}

const nodesOf = (e: Elem): number[] => (e.k === "Q" ? [e.c, e.b, e.e] : e.k === "X" ? e.n : [e.a, e.b]);

export function makePlan(nodeCount: number, elems: Elem[]): Plan {
  const n = nodeCount - 1;
  const links: Set<number>[] = Array.from({ length: n }, () => new Set<number>());
  for (const e of elems) {
    const nodes = nodesOf(e);
    for (const a of nodes) for (const b of nodes) if (a > 0 && b > 0 && a !== b) links[a - 1].add(b - 1);
  }

  // A gate or an op-amp input steers large currents while carrying none, so its own row makes a poor
  // pivot. Leaving those nodes to the end keeps the pivots sound without any reordering of rows.
  const last = new Uint8Array(n);
  for (const e of elems) if (e.k === "X") for (const t of e.m.sense) if (e.n[t] > 0) last[e.n[t] - 1] = 1;

  const order = new Int32Array(n);
  const later: Int32Array[] = [];
  const gone = new Uint8Array(n);
  for (let k = 0; k < n; k++) {
    let best = -1;
    for (let i = 0; i < n; i++) {
      if (!gone[i] && (best < 0 || last[i] < last[best] || (last[i] === last[best] && links[i].size < links[best].size))) best = i;
    }
    gone[best] = 1;
    order[k] = best;
    const rest = [...links[best]];
    later.push(Int32Array.from(rest));
    // Eliminating a node joins its neighbours to each other.
    for (const i of rest) {
      links[i].delete(best);
      for (const j of rest) if (i !== j) links[i].add(j);
    }
  }

  const slotOf = new Map<number, number>();
  const rows: number[] = [], cols: number[] = [];
  const slot = (r: number, c: number): number => {
    const key = r * n + c;
    let s = slotOf.get(key);
    if (s === undefined) {
      s = rows.length;
      slotOf.set(key, s);
      rows.push(r);
      cols.push(c);
    }
    return s;
  };
  const diag = Int32Array.from({ length: n }, (_, i) => slot(i, i));
  const below: Int32Array[] = [], right: Int32Array[] = [], update: Int32Array[] = [];
  for (let k = 0; k < n; k++) {
    const p = order[k], rest = later[k];
    below.push(rest.map((i) => slot(i, p)));
    right.push(rest.map((i) => slot(p, i)));
    const u = new Int32Array(rest.length * rest.length);
    let at = 0;
    for (const i of rest) for (const j of rest) u[at++] = slot(i, j);
    update.push(u);
  }
  const size = rows.length;
  const at = (a: number, b: number) => (a > 0 && b > 0 ? slot(a - 1, b - 1) : size);
  const slots = elems.map((e) => {
    if (e.k !== "Q" && e.k !== "X") return Int32Array.of(at(e.a, e.a), at(e.b, e.b), at(e.a, e.b), at(e.b, e.a));
    const t = nodesOf(e);
    return Int32Array.from(t.flatMap((r) => t.map((c) => at(r, c))));
  });
  return { n, slots, size, diag, order, later, below, right, update, rows: Int32Array.from(rows), cols: Int32Array.from(cols) };
}

/** The wiring of a circuit as plain numbers, to tell whether a plan still fits. */
export function signature(nodeCount: number, elems: Elem[]): Int32Array {
  let size = 1;
  for (const e of elems) size += e.k === "X" ? 1 + e.n.length : 3;
  const sig = new Int32Array(size);
  sig[0] = nodeCount;
  let at = 1;
  for (const e of elems) {
    if (e.k === "Q") {
      sig[at++] = e.c;
      sig[at++] = e.b;
      sig[at++] = e.e;
    } else if (e.k === "X") {
      sig[at++] = -1 - e.n.length;
      for (const t of e.n) sig[at++] = t;
    } else {
      sig[at++] = e.a;
      sig[at++] = e.b;
      sig[at++] = -1;
    }
  }
  return sig;
}

/**
 * Solve in place: `x` holds the right-hand side and receives the answer; `A` is overwritten.
 * Returns false when a pivot is too small to trust, and the caller should use full pivoting.
 */
export function factorSolve(plan: Plan, A: Float64Array, x: Float64Array): boolean {
  const { n, order, later, below, right, update, diag } = plan;
  for (let k = 0; k < n; k++) {
    const p = order[k];
    const piv = A[diag[p]];
    const rest = later[k], lo = below[k], ri = right[k], up = update[k];
    const m = rest.length;
    let big = 0;
    for (let i = 0; i < m; i++) big = Math.max(big, Math.abs(A[lo[i]]));
    if (!(Math.abs(piv) > 1e-18) || Math.abs(piv) < 1e-6 * big) return false;
    for (let i = 0; i < m; i++) {
      const f = A[lo[i]] / piv;
      if (f === 0) continue;
      for (let j = 0, u = i * m; j < m; j++, u++) A[up[u]] -= f * A[ri[j]];
      x[rest[i]] -= f * x[p];
    }
  }
  for (let k = n - 1; k >= 0; k--) {
    const p = order[k];
    const rest = later[k], ri = right[k];
    let s = x[p];
    for (let j = 0; j < rest.length; j++) s -= A[ri[j]] * x[rest[j]];
    x[p] = s / A[diag[p]];
  }
  return true;
}
