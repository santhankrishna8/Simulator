import { describe, expect, it } from "vitest";
import { buildGuide } from "@/build/guide";
import { bench, exampleDoc, runExample, serious, titles } from "./outputs-bench";
import type { Doc, Part } from "./model";

const part = (type: Part["type"], id: string, props: Part["props"] = {}): Part => ({ id, type, x: 0, y: 0, rot: 0, props });
/** A driver with no Arduino: a clean 5 V for the logic, batteries for the motor, everything enabled as asked. */
function loose(high: string[], wires: string[][] = [["drv.y1", "mot.pos"], ["drv.y2", "mot.neg"]]): Doc {
  const parts = [part("uno", "uno", { power: "usb" }), part("batteryAA4", "bat"), part("l293d", "drv"), part("motor", "mot"), part("resistor", "r1", { ohms: 1000 })];
  parts.forEach((p, i) => (p.x = i * 60));
  const all = [["uno.5v", "drv.vcc1"], ["uno.gnd2", "drv.gnd1"], ["bat.pos", "drv.vcc2"], ["bat.neg", "drv.gnd1"], ...high.map((h) => ["uno.5v", `drv.${h}`]), ...wires];
  const end = (s: string) => { const [p, pin] = s.split("."); return { part: p, pin }; };
  return { parts, wires: all.map(([a, b], i) => ({ id: `w${i}`, a: end(a), b: end(b), color: "#111111" })) };
}
const runLoose = (seconds: number, ...args: Parameters<typeof loose>) => bench(loose(...args), null).run(seconds);

describe("L293D motor driver", () => {
  it("runs the motor both ways and stops it", () => {
    const fwd = runLoose(4, ["en1", "a1"]);
    expect(fwd.parts.mot.rpm).toBeGreaterThan(9000);
    expect(fwd.parts.mot.i).toBeGreaterThan(0.05);
    const back = runLoose(4, ["en1", "a2"]);
    expect(back.parts.mot.rpm).toBeCloseTo(-fwd.parts.mot.rpm!, 0);
    expect(back.parts.mot.i).toBeLessThan(-0.05);
    for (const off of [["en1"], ["en1", "a1", "a2"], ["a1"]]) expect(Math.abs(runLoose(1, off).parts.mot.rpm!)).toBeLessThan(1);
  });

  it("loses about as much voltage as the datasheet says", () => {
    // 1 kΩ to ground: hardly any current, so only the junction's share is lost.
    const light = runLoose(0.2, ["en1", "a1"], [["drv.y1", "r1.a"], ["r1.b", "drv.gnd1"]]);
    const lostLight = light.volts["drv.vcc2"] - light.volts["drv.y1"];
    expect(lostLight).toBeGreaterThan(0.6);
    expect(lostLight).toBeLessThan(0.95);
    // The motor at the instant it starts: over half an amp through both sides of the bridge.
    const start = bench(loose(["en1", "a1"]), null).engine.advance(loose(["en1", "a1"]), new Set(), 0.002);
    expect(start.parts.mot.i).toBeGreaterThan(0.45);
    expect(start.parts.mot.i).toBeLessThan(0.6);
    expect(start.volts["drv.vcc2"] - start.volts["drv.y1"]).toBeGreaterThan(1.25);
    expect(start.volts["drv.vcc2"] - start.volts["drv.y1"]).toBeLessThan(1.5);
    expect(start.volts["drv.y2"]).toBeGreaterThan(1.05);
    expect(start.volts["drv.y2"]).toBeLessThan(1.3);
  });

  it("takes the motor's current from the battery, not from the Arduino", () => {
    const s = runLoose(0.05, ["en1", "a1"]);
    expect(s.parts.bat.i).toBeGreaterThan(0.4);
    expect(s.parts.uno.i).toBeLessThan(0.04);
  });

  it("the example follows its knob: forward, stopped, slow and back", () => {
    const t = runExample("motorknob");
    const bad = new Set<string>();
    const run = (seconds: number) => t.run(seconds, (s) => serious(s).forEach((w) => bad.add(w)));
    const fast = run(4).parts.mot.rpm!;
    expect(fast).toBeGreaterThan(8000);
    t.prop("pot1", "t", 0.62);
    const slow = run(5).parts.mot.rpm!;
    expect(slow).toBeGreaterThan(1000);
    expect(slow).toBeLessThan(fast * 0.85);
    t.prop("pot1", "t", 0.05);
    const s = run(5);
    expect(s.parts.mot.rpm).toBeLessThan(-8000);
    expect(s.parts.mot.i).toBeLessThan(0);
    t.prop("pot1", "t", 0.5);
    expect(Math.abs(run(8).parts.mot.rpm!)).toBeLessThan(1500); // switched off, it coasts to a stop
    expect([...bad]).toEqual([]);
  });

  it("says when the motor supply or the shared ground is missing", () => {
    for (const lead of ["pos", "neg"]) {
      const t = runExample("motorknob");
      t.unwire("bat", lead);
      const s = t.run(0.8);
      expect(Math.abs(s.parts.mot.rpm!), lead).toBeLessThan(1);
      expect(titles(s), lead).toContain("The motor driver has no motor supply");
    }
  });

  it("does nothing without its 5 V logic supply", () => {
    const d = loose(["en1", "a1"]);
    d.wires = d.wires.filter((w) => w.b.pin !== "vcc1");
    const s = bench(d, null).run(0.5);
    expect(s.parts.mot.rpm).toBeCloseTo(0, 6);
    expect(titles(s)).toContain("Motor driver has no power");
  });

  it("warns that the enable pin is low", () => {
    expect(titles(runLoose(0.2, ["a1"]))).toContain("The motor driver's outputs are switched off");
  });

  it("warns of too much current, and shuts down when an output is shorted", () => {
    const t = bench(loose(["en1", "a1"], [["drv.y1", "drv.gnd2"]]), null);
    expect(titles(t.run(0.1))).toContain("The motor driver is over its current limit");
    const s = t.run(2);
    expect(titles(s)).toContain("The motor driver has overheated and switched itself off");
    expect(s.parts.bat.i).toBeLessThan(0.05);
  });

  it("is in the build guide", () => {
    const g = buildGuide(exampleDoc("motorknob"));
    expect(g.bom.map((b) => b.name)).toContain("L293D motor driver");
    expect(g.checks.join(" ")).toMatch(/Join all the grounds/);
  });
});
