import { describe, expect, it } from "vitest";
import { circuit, example, serious, titles } from "./testbench";

const supply = (volts: string, ohms: number, reversed = false) =>
  circuit({ b: ["battery9v"], r: ["resistor", { ohms }], z: ["zener", { volts }] }, [
    "b.pos r.a", `r.b z.${reversed ? "anode" : "cathode"}`, `z.${reversed ? "cathode" : "anode"} b.neg`,
  ]);

describe("zener diode", () => {
  it("has its rated voltage at the datasheet's test current", () => {
    // 1N4733A: 5.1 V at 49 mA. (9 - 5.1) / 0.049 = 79.6 ohms, less the battery's own 1.7.
    const s = supply("5.1", 77.9).run(0.02);
    expect(s.parts.z.v).toBeCloseTo(5.1, 1);
    expect(s.parts.z.i).toBeCloseTo(0.049, 3);
    // 1N4728A: 3.3 V at 76 mA: (9 - 3.3) / 0.076 = 75 ohms.
    const t = supply("3.3", 73.3).run(0.02);
    expect(t.parts.z.v).toBeCloseTo(3.3, 1);
    expect(t.parts.z.i).toBeCloseTo(0.076, 2);
  });

  it("steadies a voltage: a 10 mA load moves the output by about its slope times 10 mA", () => {
    const parts = { b: ["battery9v"], r: ["resistor", { ohms: 150 }], z: ["zener", { volts: "5.1" }] } as const;
    const wires = ["b.pos r.a", "r.b z.cathode", "z.anode b.neg"];
    const idle = circuit({ ...parts } as never, wires).run(0.02).parts.z.v;
    const loaded = circuit({ ...parts, l: ["resistor", { ohms: 500 }] } as never, [...wires, "l.a z.cathode", "l.b b.neg"]).run(0.02).parts.z.v;
    expect(idle - loaded).toBeGreaterThan(0.04);
    expect(idle - loaded).toBeLessThan(0.15); // the bare divider would fall by more than 2 V
  });

  it("blocks below its voltage", () => {
    const s = supply("9.1", 1000).run(0.02); // a 9 V battery never quite gets there
    expect(s.parts.z.i).toBeLessThan(0.002);
    expect(s.parts.z.v).toBeGreaterThan(8);
  });

  it("is an ordinary diode forwards, and says so", () => {
    const s = supply("5.1", 1000, true).run(0.02);
    expect(-s.parts.z.v).toBeGreaterThan(0.6);
    expect(-s.parts.z.v).toBeLessThan(0.9);
    expect(titles(s)).toContain("in forwards");
  });

  it("burns out without a resistor, and works again once replaced", () => {
    const t = circuit({ b: ["battery9v"], z: ["zener", { volts: "5.1" }] }, ["b.pos z.cathode", "z.anode b.neg"]);
    const s = t.run(1.5);
    expect(s.parts.z.burned).toBe(true);
    expect(s.parts.b.i).toBeLessThan(1e-6);
    expect(titles(s)).toContain("Zener diode burnt out");
    t.engine.replace("z");
    expect(t.run(0.02).parts.z.i).toBeGreaterThan(0.1);
  });

  it("example: holds about 5 V, and 3.3 V when changed", () => {
    const t = example("zener");
    let s = t.run(0.05);
    expect(parseFloat(s.parts.m1.reading!)).toBeGreaterThan(4.8);
    expect(parseFloat(s.parts.m1.reading!)).toBeLessThan(5.1);
    expect(serious(s)).toEqual([]);
    t.prop("z1", "volts", "3.3");
    s = t.run(0.05);
    expect(parseFloat(s.parts.m1.reading!)).toBeGreaterThan(2.6);
    expect(parseFloat(s.parts.m1.reading!)).toBeLessThan(3.4);
  });
});
