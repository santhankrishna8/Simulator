import type { Elem } from "../solver";

/**
 * Whether anything sets a node's voltage: a source, ground, or a path through wires, resistors,
 * coils or diodes to one. A gate or logic input with no such path is floating. Pins of the Uno that
 * are inputs count as nothing, as does the far side of a capacitor.
 */
export class Drive {
  private at = new Map<number, Elem[]>();
  private known = new Map<number, boolean>();

  constructor(elems: Elem[]) {
    const put = (n: number, e: Elem) => {
      const list = this.at.get(n);
      if (list) list.push(e);
      else this.at.set(n, [e]);
    };
    for (const e of elems) {
      if (e.k === "X") e.n.forEach((n) => put(n, e));
      else if (e.k === "Q") [e.c, e.b, e.e].forEach((n) => put(n, e));
      else {
        put(e.a, e);
        put(e.b, e);
      }
    }
  }

  /** Whether a node has anything on it besides one part's own elements. */
  wired(node: number, part: string): boolean {
    return (this.at.get(node) ?? []).some((e) => e.k === "W" || e.part !== part);
  }

  driven(node: number): boolean {
    const was = this.known.get(node);
    if (was !== undefined) return was;
    const seen = new Set([node]), todo = [node];
    let found = false;
    while (todo.length && !found) {
      const n = todo.pop()!;
      if (n === 0) found = true;
      for (const e of this.at.get(n) ?? []) {
        if (e.k === "Q") found = true;
        else if (e.k === "X") found ||= !e.m.sense.some((t) => e.n[t] === n);
        else if (e.k === "V") found ||= e.r < 1e8;
        else if (e.k !== "C" && !(e.k === "R" && e.r >= 1e8)) {
          const other = e.a === n ? e.b : e.a;
          if (!seen.has(other)) {
            seen.add(other);
            todo.push(other);
          }
        }
      }
    }
    seen.forEach((n) => this.known.set(n, found));
    return found;
  }
}
