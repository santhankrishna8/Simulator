import { afterEach, describe, expect, it, vi } from "vitest";
import { addFrame } from "@/lessons/trace";
import type { Frame } from "@/lessons/types";
import { EXAMPLES } from "./examples";
import { PACES, Pacer, paceName } from "./pace";
import { PREBUILT } from "./prebuilt.generated";
import type { FromWorker, ToWorker } from "./worker";

describe("pacing", () => {
  it.each(PACES)("covers the right simulated time at pace %d", (pace) => {
    const p = new Pacer();
    p.restart(pace);
    let sum = 0;
    for (let i = 0; i < 1000; i++) {
      const dt = p.take(0.016);
      // Slow motion moves in whole solver steps, never in slivers.
      if (pace !== 1) expect(Math.abs(dt / 0.0002 - Math.round(dt / 0.0002))).toBeLessThan(1e-6);
      sum += dt;
    }
    expect(sum).toBeGreaterThan(16 * pace - 0.0003);
    expect(sum).toBeLessThan(16 * pace + 1e-6);
    expect(p.speed).toBeCloseTo(1);
  });
  it("does not catch up after a long sleep, and reports falling behind", () => {
    const p = new Pacer();
    expect(p.take(10)).toBe(0.05);
    p.restart(0.1);
    expect(p.take(10)).toBeCloseTo(0.005);
    for (let i = 0; i < 100; i++) p.take(0.1);
    expect(p.speed).toBeCloseTo(0.5);
  });
  it("names speeds the way people say them", () => {
    expect(PACES.map(paceName)).toEqual(["Full speed", "1/2 speed", "1/10 speed", "1/100 speed"]);
  });
});

describe("the worker", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  async function start() {
    vi.resetModules();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    const out: FromWorker[] = [];
    const self = { postMessage: (m: FromWorker) => out.push(m), onmessage: null as null | ((e: { data: ToWorker }) => void) };
    vi.stubGlobal("self", self);
    await import("./worker");
    const send = (data: ToWorker) => self.onmessage!({ data });
    const frames = () => out.flatMap((m) => (m.t === "frame" ? [m] : []));
    send({ t: "doc", doc: EXAMPLES.find((e) => e.id === "blink")!.doc });
    send({ t: "program", hex: PREBUILT.blink });
    return { send, frames, out, time: () => frames().at(-1)?.snapshot.time ?? 0 };
  }

  it("runs slowly, and changes speed while running", async () => {
    const w = await start();
    w.send({ t: "pace", pace: 0.1 });
    w.send({ t: "run", on: true });
    vi.advanceTimersByTime(1000);
    expect(w.time()).toBeGreaterThan(0.095);
    expect(w.time()).toBeLessThan(0.105);
    w.send({ t: "pace", pace: 1 });
    const before = w.time();
    vi.advanceTimersByTime(1000);
    expect(w.time() - before).toBeGreaterThan(0.95);
    expect(w.time() - before).toBeLessThan(1.05);
  });

  it("steps by a millisecond only while paused", async () => {
    const w = await start();
    w.send({ t: "step", seconds: 0.001 });
    w.send({ t: "step", seconds: 0.001 });
    expect(w.time()).toBeCloseTo(0.002, 6);
    vi.advanceTimersByTime(500);
    expect(w.frames()).toHaveLength(2); // nothing moves by itself
    w.send({ t: "run", on: true });
    const n = w.frames().length, t = w.time();
    w.send({ t: "step", seconds: 0.001 });
    expect(w.frames()).toHaveLength(n);
    expect(w.time()).toBe(t);
    w.send({ t: "run", on: false });
    w.send({ t: "step", seconds: 0.001 });
    expect(w.time()).toBeCloseTo(t + 0.001, 6);
  });

  it("goes back to zero on reset and marks what follows with the new epoch, keeping the pace", async () => {
    const w = await start();
    w.send({ t: "pace", pace: 0.01 });
    w.send({ t: "run", on: true });
    vi.advanceTimersByTime(200);
    w.send({ t: "run", on: false });
    w.send({ t: "reset", epoch: 7 });
    w.send({ t: "step", seconds: 0.001 });
    expect(w.frames().at(-1)!.epoch).toBe(7);
    expect(w.time()).toBeCloseTo(0.001, 6);
    w.send({ t: "run", on: true });
    vi.advanceTimersByTime(1000);
    expect(w.time()).toBeGreaterThan(0.009);
    expect(w.time()).toBeLessThan(0.012);
  });

  it("works out the same result in slow motion as at full speed", async () => {
    const lit = async (pace: number, seconds: number) => {
      const w = await start();
      w.send({ t: "pace", pace });
      w.send({ t: "run", on: true });
      vi.advanceTimersByTime((seconds / pace) * 1000);
      return w.frames().filter((f) => f.snapshot.time > 0.1 && f.snapshot.time < 0.45).map((f) => f.snapshot.parts);
    };
    const id = EXAMPLES.find((e) => e.id === "blink")!.doc.parts.find((p) => p.type === "led")!.id;
    const fast = (await lit(1, 0.6)).map((p) => p[id].i);
    const slow = (await lit(0.1, 0.6)).map((p) => p[id].i);
    expect(Math.max(...fast)).toBeGreaterThan(0.005);
    expect(Math.max(...slow)).toBeCloseTo(Math.max(...fast), 6);
    expect(Math.min(...slow)).toBeCloseTo(Math.min(...fast), 6);
  });
});

describe("a lesson's memory of recent frames", () => {
  const frame = (t: number, glow: number, pressed = false): Frame => ({ t, pressed, parts: { led: { i: glow / 50, v: 2, glow } } });
  const feed = (dt: number, seconds: number, glow: (t: number) => number) => {
    let trace: Frame[] = [];
    for (let n = 1; n * dt <= seconds; n++) trace = addFrame(trace, frame(n * dt, glow(n * dt)), (n - 1) * dt);
    return trace;
  };

  it("leaves full-speed frames as they are", () => {
    const trace = feed(0.016, 1, () => 1);
    expect(trace).toHaveLength(62);
    expect(trace[0]).toEqual(frame(0.016, 1));
  });
  it("covers as much time in slow motion", () => {
    const blink = (t: number) => (Math.floor(t / 0.5) % 2 ? 0 : 1);
    const trace = feed(0.0002, 3, blink);
    expect(trace.length).toBeGreaterThan(150);
    expect(trace.length).toBeLessThan(220);
    let changes = 0;
    for (let i = 1; i < trace.length; i++) if ((trace[i].parts.led.glow! > 0.5) !== (trace[i - 1].parts.led.glow! > 0.5)) changes++;
    expect(changes).toBe(5);
  });
  it("sees a dimmed LED as dim, not as blinking", () => {
    // 25% of a 2 ms cycle. At full speed the engine reports the mean current's glow, 0.25 ^ 0.6.
    const trace = feed(0.0002, 1, (t) => (Math.round(t / 0.0002) % 8 < 2 ? 1 : 0)).slice(0, -1);
    for (const f of trace) expect(f.parts.led.glow).toBeCloseTo(0.25 ** 0.6, 1);
  });
  it("keeps a press apart from what came before", () => {
    let trace = addFrame([], frame(0.0002, 0), 0);
    trace = addFrame(trace, frame(0.0004, 1, true), 0.0002);
    expect(trace.map((f) => f.pressed)).toEqual([false, true]);
  });
  it("starts afresh after a reset", () => {
    let trace = addFrame([], frame(5, 0), 4.999);
    trace = addFrame(trace, frame(0.001, 1), 0);
    expect(trace).toHaveLength(2);
  });
});
