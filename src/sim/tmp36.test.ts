import { describe, expect, it } from "vitest";
import { Engine, type Snapshot } from "./engine";
import type { Doc, Part, Wire } from "./model";

let n = 0;
const part = (type: Part["type"], id: string, props: Part["props"] = {}, x = 0, y = 0): Part => ({ id, type, x, y, rot: 0, props });
const wire = (a: string, b: string): Wire => {
  const [pa, ia] = a.split("."), [pb, ib] = b.split(".");
  return { id: `w${n++}`, a: { part: pa, pin: ia }, b: { part: pb, pin: ib }, color: "#000" };
};

function run(doc: Doc, seconds = 0.1): Snapshot {
  const engine = new Engine();
  let last!: Snapshot;
  for (let k = 0; k < Math.round(seconds / 0.01); k++) last = engine.advance(doc, new Set(), 0.01);
  return last;
}

/** A 2×AA (3 V) battery across +Vs and GND, with a 1 MΩ meter-like load on the output. */
function powered(celsius: number): Doc {
  return {
    parts: [part("batteryAA2", "bat"), part("tmp36", "t", { celsius }), part("resistor", "rl", { ohms: 1e6 })],
    wires: [wire("bat.pos", "t.vcc"), wire("t.gnd", "bat.neg"), wire("t.vout", "rl.a"), wire("rl.b", "bat.neg")],
  };
}

describe("TMP36 temperature sensor", () => {
  it("outputs 0.75 V at 25 °C", () => {
    const s = run(powered(25));
    expect(Math.abs(s.parts.t.v - 0.75)).toBeLessThan(0.01);
    expect(s.parts.t.extra?.Supply).toBe("OK");
    expect(s.warnings.some((w) => w.part === "t")).toBe(false);
  });

  it("outputs 1.5 V at 100 °C", () => {
    const s = run(powered(100));
    expect(Math.abs(s.parts.t.v - 1.5)).toBeLessThan(0.01);
  });

  it("reads correctly from an Uno's 5V supply", () => {
    const doc: Doc = {
      parts: [part("uno", "u"), part("tmp36", "t", { celsius: 25 })],
      wires: [wire("u.5v", "t.vcc"), wire("t.gnd", "u.gnd1"), wire("t.vout", "u.a0")],
    };
    const s = run(doc);
    expect(Math.abs(s.parts.t.v - 0.75)).toBeLessThan(0.01);
  });

  it("does not drive its output without a supply", () => {
    const doc: Doc = {
      parts: [part("batteryAA2", "bat"), part("tmp36", "t", { celsius: 25 }), part("resistor", "rl", { ohms: 10000 })],
      wires: [wire("t.gnd", "bat.neg"), wire("t.vout", "rl.a"), wire("rl.b", "bat.neg")],
    };
    const s = run(doc);
    expect(Math.abs(s.parts.t.v)).toBeLessThan(0.05);
    expect(s.parts.t.extra?.Supply).toBe("Too low (needs 2.7 V)");
    expect(s.warnings.some((w) => w.part === "t" && w.level === "info")).toBe(true);
  });
});
