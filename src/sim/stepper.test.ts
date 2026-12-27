import { describe, expect, it } from "vitest";
import { buildGuide } from "@/build/guide";
import { CPU_HZ } from "./mcu";
import { Stepper, coilPull } from "./outputs";
import { bench, exampleDoc, hasCompiler, hexOf, runExample, serious, titles } from "./outputs-bench";

const FULL = [[1, 1, 0, 0], [0, 1, 1, 0], [0, 0, 1, 1], [1, 0, 0, 1]];
const HALF = [[1, 0, 0, 0], [1, 1, 0, 0], [0, 1, 0, 0], [0, 1, 1, 0], [0, 0, 1, 0], [0, 0, 1, 1], [0, 0, 0, 1], [1, 0, 0, 1]];

/** The motor alone, with pins changed at exact microseconds. */
function rig() {
  let us = 0;
  let nextStep = 200;
  const motor = new Stepper({ cycles: () => (us * CPU_HZ) / 1e6, schedule: () => {}, drive: () => {} });
  const env = (dt: number) => ({ v: () => 0, dt, vcc: 5, amps: () => 0, backlightAmps: 0 });
  motor.step(env(1e-9));
  const wait = (micro: number) => {
    const end = us + micro;
    while (nextStep <= end) {
      us = nextStep;
      motor.step(env(0.0002));
      nextStep += 200;
    }
    us = end;
  };
  let at = 0;
  return {
    motor, wait,
    /** Step through a sequence, writing the pins one after another as a sketch does. */
    go(seq: number[][], steps: number, micro: number) {
      for (let i = 0; i < Math.abs(steps); i++) {
        at += Math.sign(steps);
        seq[((at % seq.length) + seq.length) % seq.length].forEach((v, k) => {
          motor.input(`in${k + 1}`, !!v);
          wait(4);
        });
        wait(micro - 16);
      }
    },
    get turned() { return motor.live().deg!; },
  };
}

describe("stepper motor", () => {
  it("knows where each pair of coils pulls", () => {
    const at = (...on: number[]) => coilPull(on.map(Boolean));
    HALF.forEach((c, i) => expect(at(...c)).toBeCloseTo(i, 6));
    for (const c of [[0, 0, 0, 0], [1, 0, 1, 0], [0, 1, 0, 1], [1, 1, 1, 1]]) expect(at(...c)).toBeNull();
    expect(at(1, 1, 1, 0)).toBeCloseTo(2, 6);
  });

  it("makes one turn from 2048 full steps or 4096 half steps, either way", () => {
    const a = rig();
    a.go(FULL, 4, 2500); // settle onto a full-step position
    const from = a.turned;
    a.go(FULL, 2048, 2500);
    expect(a.turned - from).toBeCloseTo(360, 1);
    a.go(FULL, -1024, 2500);
    expect(a.turned - from).toBeCloseTo(180, 1);
    const b = rig();
    b.go(HALF, 8, 1200);
    const start = b.turned;
    b.go(HALF, 4096, 1200);
    expect(b.turned - start).toBeCloseTo(360, 1);
  });

  it("keeps up at 500 full steps a second, stalls when stepped faster, and recovers", () => {
    const r = rig();
    r.go(FULL, 400, 2000);
    const ok = r.turned;
    expect(ok).toBeGreaterThan(69);
    expect(r.motor.warnings()).toEqual([]);
    for (const micro of [1600, 1000, 300, 30]) {
      r.go(FULL, 400, micro);
      r.motor.step({ v: () => 0, dt: 1e-9, vcc: 5, amps: () => 0, backlightAmps: 0 });
      expect(r.motor.live().extra!.State, `${micro} µs`).toBe("Stalled: stepped too fast");
      expect(r.turned - ok, `${micro} µs`).toBeLessThan(6);
      r.wait(600_000);
      expect(r.motor.warnings()).toEqual([]);
    }
    const before = r.turned;
    r.go(FULL, 512, 2500);
    expect(r.turned - before).toBeGreaterThan(89);
  });

  it("the example turns the shaft once, on USB power, and says so", () => {
    const t = runExample("stepturn");
    const s = t.run(5.3);
    expect(serious(s)).toEqual([]);
    expect(t.serial).toContain("Clockwise");
    expect(s.parts.step.deg).toBeGreaterThan(359.5);
    expect(s.parts.step.deg).toBeLessThan(361);
    const amps = s.parts.uno.i; // it holds still with two coils on
    expect(amps).toBeGreaterThan(0.14);
    expect(amps).toBeLessThan(0.2);
    expect(Object.values(s.parts.step.channels!).filter((v) => v > 0.9)).toHaveLength(2);
    const later = t.run(1.5);
    expect(t.serial).toContain("Anticlockwise");
    expect(later.parts.step.deg).toBeLessThan(330);
    expect(later.parts.step.extra!.State).toBe("Turning anticlockwise");
  });

  it("does nothing without power", () => {
    const t = runExample("stepturn");
    t.unwire("step", "vcc");
    const s = t.run(0.5);
    expect(s.parts.step.deg).toBe(0);
    expect(titles(s)).toContain("Stepper motor has no power");
  });

  it("only hums with IN2 and IN3 swapped, and says why", () => {
    const t = runExample("stepturn");
    t.rewire("step", "in2", { part: "step", pin: "x" });
    t.rewire("step", "in3", { part: "step", pin: "in2" });
    t.rewire("step", "x", { part: "step", pin: "in3" });
    const s = t.run(2);
    expect(Math.abs(s.parts.step.deg!)).toBeLessThan(2);
    expect(titles(s)).toContain("The stepper's coils are working against each other");
  });

  it.skipIf(!hasCompiler)("stalls when the real library is asked for 30 turns a minute, and runs at 15", async () => {
    const sketch = (rpm: number) => `#include <Stepper.h>\nStepper m(2048, 8, 10, 9, 11);\nvoid setup(){ m.setSpeed(${rpm}); }\nvoid loop(){ m.step(1); }\n`;
    const slow = bench(exampleDoc("stepturn"), await hexOf(sketch(15))).run(2);
    expect(slow.parts.step.deg).toBeGreaterThan(175);
    expect(serious(slow)).toEqual([]);
    const fast = bench(exampleDoc("stepturn"), await hexOf(sketch(30))).run(2);
    expect(fast.parts.step.deg).toBeLessThan(5);
    expect(titles(fast)).toContain("The stepper motor is being stepped too fast");
  });

  it("is in the build guide", () => {
    const g = buildGuide(exampleDoc("stepturn"));
    expect(g.bom.map((b) => b.name)).toContain("28BYJ-48 stepper motor, 5 V, with ULN2003 driver board");
    expect(g.checks.join(" ")).toMatch(/IN1, IN3, IN2, IN4/);
  });
});
