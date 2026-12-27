import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { compile, ROOT } from "../../compile-service/compile.mjs";
import { Engine, type Snapshot } from "./engine";
import { EXAMPLES } from "./examples";
import { Pir } from "./inputs";
import { collides, type Doc } from "./model";
import { gravity, Mpu6050, rotation, type Motion } from "./mpu6050";
import { PREBUILT } from "./prebuilt.generated";

/** An example on a bench of its own. `hex` replaces its sketch. */
function boot(id: string, change?: (d: Doc) => void, hex = PREBUILT[id]) {
  const doc = structuredClone(EXAMPLES.find((e) => e.id === id)!.doc);
  change?.(doc);
  const engine = new Engine();
  engine.loadProgram(hex);
  let pressed = new Set<string>();
  let serial = "";
  return {
    doc,
    run: (seconds: number, each?: (s: Snapshot) => void) => {
      let s!: Snapshot;
      for (let k = 0; k < Math.round(seconds / 0.01); k++) {
        s = engine.advance(doc, pressed, 0.01);
        serial += engine.takeSerial();
        each?.(s);
      }
      return s;
    },
    press: (...ids: string[]) => { pressed = new Set(ids); },
    prop: (part: string, key: string, v: number | string) => { doc.parts.find((p) => p.id === part)!.props[key] = v; },
    /** The last full line printed. */
    get line() { return serial.split(/\r?\n/).at(-2) ?? ""; },
    get serial() { return serial; },
  };
}
const unwire = (d: Doc, part: string, pin: string) => { d.wires = d.wires.filter((w) => ![w.a, w.b].some((e) => e.part === part && e.pin === pin)); };
const noCompiler = !existsSync(`${ROOT}/build/core.a`);
const build = async (sketch: string) => {
  const r = await compile(sketch);
  if (!r.ok) throw new Error(JSON.stringify(r.diagnostics));
  return r.hex;
};
const titles = (s: Snapshot) => s.warnings.map((w) => w.title);

it("the examples have clean wiring and no warnings", () => {
  for (const id of ["joystick", "encoder", "intruder", "tilt", "plant"]) {
    const t = boot(id);
    for (const p of t.doc.parts) expect(collides(t.doc, p), `${id}/${p.id}`).toBe(false);
    expect(titles(t.run(0.3)), id).toEqual([]);
  }
});

describe("joystick", () => {
  const axes = (line: string) => /x (\d+)  y (\d+)/.exec(line)!.slice(1).map(Number);
  it("rests in the middle and follows the stick on both axes", () => {
    const t = boot("joystick");
    t.run(0.3);
    expect(axes(t.line).every((v) => Math.abs(v - 512) <= 2)).toBe(true);
    t.prop("joy", "x", -100);
    t.prop("joy", "y", 100);
    t.run(0.4);
    expect(axes(t.line)[0]).toBeLessThan(3);
    expect(axes(t.line)[1]).toBeGreaterThan(1020);
    expect(t.line).toContain("left  down");
    t.prop("joy", "x", 50);
    t.prop("joy", "y", -50);
    t.run(0.4);
    expect(Math.abs(axes(t.line)[0] - 767)).toBeLessThan(4);
    expect(Math.abs(axes(t.line)[1] - 256)).toBeLessThan(4);
  });
  it("closes its switch only while pushed", () => {
    const t = boot("joystick");
    t.run(0.3);
    expect(t.line).not.toContain("pushed");
    t.press("joy");
    expect(t.run(0.4).parts.uno.uno!.l).toBe(true);
    expect(t.line).toContain("pushed");
    t.press();
    t.run(0.4);
    expect(t.line).not.toContain("pushed");
  });
  it("reads full scale everywhere without GND, and says why", () => {
    const t = boot("joystick", (d) => unwire(d, "joy", "gnd"));
    const s = t.run(0.3);
    expect(Math.min(...axes(t.line))).toBeGreaterThan(1020);
    expect(titles(s)).toContain("Joystick has no power");
  });
  it("points out a switch with no pull-up", () => {
    // The knob example never sets up pin 2, so it stays a plain input.
    const t = boot("joystick", undefined, PREBUILT.knob);
    expect(titles(t.run(0.1))).toContain("The joystick's switch needs a pull-up");
    t.press("joy");
    expect(titles(t.run(0.1))).toEqual([]);
  });
});

describe("rotary encoder", () => {
  const turn = (t: ReturnType<typeof boot>, to: number) => {
    t.prop("knob", "turns", to);
    t.run(0.3);
  };
  it("is counted by an interrupt in both directions, and its push goes back to zero", () => {
    const t = boot("encoder");
    t.run(0.05);
    expect(t.line).toBe("Clicks: 0");
    turn(t, 5);
    expect(t.serial).toContain("Clicks: 1\r\nClicks: 2\r\nClicks: 3\r\nClicks: 4\r\nClicks: 5\r\n");
    turn(t, -3);
    expect(t.line).toBe("Clicks: -3");
    t.press("knob");
    t.run(0.1);
    expect(t.line).toBe("Clicks: 0");
  });
  it("starts from wherever the knob was left, and never loses clicks from a fast spin", () => {
    const t = boot("encoder", (d) => { d.parts.find((p) => p.id === "knob")!.props.turns = 40; });
    t.run(0.05);
    expect(t.line).toBe("Clicks: 0");
    t.prop("knob", "turns", 100);
    t.run(1.6);
    expect(t.line).toBe("Clicks: 60");
  });
  it("counts backwards with CLK and DT swapped", () => {
    const t = boot("encoder", (d) => {
      for (const w of d.wires) if (w.a.pin === "clk" || w.a.pin === "dt") w.a.pin = w.a.pin === "clk" ? "dt" : "clk";
    });
    t.run(0.05);
    turn(t, 4);
    expect(t.line).toBe("Clicks: -4");
  });
  it("counts nothing without GND, and says why", () => {
    const t = boot("encoder", (d) => unwire(d, "knob", "gnd"));
    t.run(0.05);
    t.prop("knob", "turns", 4);
    const s = t.run(0.3);
    expect(t.line).toBe("Clicks: 0");
    expect(titles(s)).toContain("Rotary encoder has no power");
  });

  describe.skipIf(noCompiler)("with other kinds of sketch", () => {
    it("polling for a change on CLK counts every click once", async () => {
      const hex = await build(`int counter = 0, last;
void setup() { Serial.begin(9600); pinMode(2, INPUT); pinMode(3, INPUT); last = digitalRead(2); }
void loop() {
  int clk = digitalRead(2);
  if (clk != last && clk == LOW) {
    if (digitalRead(3) != clk) counter++; else counter--;
    Serial.print("Position: "); Serial.println(counter);
  }
  last = clk;
  delay(1);
}`);
      const t = boot("encoder", undefined, hex);
      t.run(0.05);
      turn(t, 7);
      expect(t.line).toBe("Position: 7");
      turn(t, 2);
      expect(t.line).toBe("Position: 2");
    });
    it("a full quadrature decoder on both pins sees four clean steps a click", async () => {
      const hex = await build(`const int8_t STEP[16] = { 0, -1, 1, 2, 1, 0, 2, -1, -1, 2, 0, 1, 2, 1, -1, 0 };
volatile int steps = 0, bad = 0;
volatile byte state = 3;
void change() {
  state = ((state << 2) | (digitalRead(2) << 1) | digitalRead(3)) & 15;
  if (STEP[state] == 2) bad++; else steps += STEP[state];
}
void setup() {
  Serial.begin(9600);
  attachInterrupt(0, change, CHANGE);
  attachInterrupt(1, change, CHANGE);
}
void loop() { Serial.print(steps); Serial.print(" bad "); Serial.println(bad); delay(20); }`);
      const t = boot("encoder", undefined, hex);
      t.run(0.05);
      turn(t, 6);
      const [, right] = /^(-?\d+) bad 0$/.exec(t.line)!;
      expect(Math.abs(Number(right))).toBe(24);
      turn(t, -1);
      expect(t.line).toBe(`${-Number(right) / 6} bad 0`);
    });
  });
});

describe("motion sensor", () => {
  /** The sensor alone, without a chip to emulate: when its output changes, given who is moving when. */
  const edges = (mode: string, seconds: number, moving: (t: number) => boolean) => {
    const pir = new Pir({ cycles: () => 0, schedule: () => {}, drive: () => {} });
    pir.props = { hold: 3, mode };
    const out: string[] = [];
    let was = false;
    for (let k = 1; k <= seconds * 100; k++) {
      pir.pushed = moving(k / 100);
      pir.step({ v: () => 0, dt: 0.01, vcc: 5, backlightAmps: 0, amps: () => 0 });
      const high = pir.driver().v > 2;
      if (high !== was) out.push(`${high ? "up" : "down"} ${(k / 100).toFixed(1)}`);
      was = high;
    }
    return out;
  };
  it("sounds the alarm when someone moves, for the hold time after the last movement", () => {
    const t = boot("intruder");
    t.run(2.5);
    expect(t.line).toBe("On guard");
    t.press("pir");
    let s = t.run(1);
    expect(t.line).toBe("Someone moved!");
    expect(s.parts.bz.sounding).toBe(true);
    expect(s.volts["pir.out"]).toBeCloseTo(3.3, 2);
    t.press();
    s = t.run(2.8);
    expect(s.parts.bz.sounding).toBe(true);
    s = t.run(0.4);
    expect(s.parts.bz.sounding).toBe(false);
    expect(t.line).toBe("All quiet");
  });
  it("stays high through movement at H, and pulses with a blind gap at L", () => {
    expect(edges("H", 12, () => true)).toEqual(["up 2.0"]);
    expect(edges("L", 12, () => true)).toEqual(["up 2.0", "down 5.0", "up 7.5", "down 10.5"]);
  });
  it("ignores movement for 2.5 seconds after the output drops, and while warming up", () => {
    expect(edges("H", 6, (t) => t < 1.9)).toEqual([]);
    expect(edges("H", 12, (t) => (t > 3 && t < 4) || t > 7.5)).toEqual(["up 3.0", "down 7.0", "up 9.5"]);
  });
  it("does nothing without power, or with its supply pins swapped", () => {
    const t = boot("intruder", (d) => unwire(d, "pir", "vcc"));
    t.press("pir");
    const s = t.run(3);
    expect(t.line).toBe("On guard");
    expect(titles(s)).toContain("Motion sensor has no power");
    const u = boot("intruder", (d) => { for (const w of d.wires) if (w.a.part === "pir" && w.a.pin !== "out") w.a.pin = w.a.pin === "vcc" ? "gnd" : "vcc"; });
    u.press("pir");
    expect(titles(u.run(3))).toContain("Motion sensor has no power");
    expect(u.line).toBe("On guard");
  });
});

describe("MPU-6050 registers", () => {
  const still: Motion = { pitch: 0, roll: 0, pitchRate: 0, rollRate: 0, celsius: 25 };
  const set = (c: Mpu6050, reg: number, ...bytes: number[]) => {
    c.start();
    c.connect(true);
    [reg, ...bytes].forEach((b) => c.write(b));
    c.stop();
  };
  const words = (c: Mpu6050, reg: number, n: number) => {
    set(c, reg);
    c.start();
    c.connect(false);
    return Array.from({ length: n }, () => {
      const v = (c.read() << 8) | c.read();
      return v > 32767 ? v - 65536 : v;
    });
  };
  it("starts asleep with nothing to say, and always answers 0x68 to WHO_AM_I", () => {
    const c = new Mpu6050();
    expect(words(c, 0x3b, 7)).toEqual([0, 0, 0, 0, 0, 0, 0]);
    expect(words(c, 0x74, 1)).toEqual([0x68]);
    expect(c.readAsleep).toBe(true);
    set(c, 0x6b, 0);
    expect(c.readAsleep).toBe(false);
    expect(words(c, 0x3b, 7)).toEqual([0, 0, 16384, -3920, 0, 0, 0]);
  });
  it("shares gravity between its axes as the board tilts", () => {
    const at = (pitch: number, roll: number) => gravity({ ...still, pitch, roll }).map((v) => +v.toFixed(3) + 0);
    expect(at(0, 90)).toEqual([0, 1, 0]);
    expect(at(90, 0)).toEqual([-1, 0, 0]);
    expect(at(0, 180)).toEqual([0, 0, -1]);
    expect(at(30, 0)).toEqual([-0.5, 0, 0.866]);
    for (const [p, r] of [[20, 50], [-70, 160]]) expect(Math.hypot(...gravity({ ...still, pitch: p, roll: r }))).toBeCloseTo(1, 9);
  });
  it("has gyroscope axes that agree with how gravity moves between them", () => {
    const m: Motion = { ...still, pitch: 20, roll: 50, pitchRate: 30, rollRate: -40 };
    const dt = 1e-5, g = gravity(m), rad = Math.PI / 180;
    const next = gravity({ ...m, pitch: m.pitch + m.pitchRate * dt, roll: m.roll + m.rollRate * dt });
    const [x, y, z] = rotation(m).map((d) => d * rad);
    // Seen from a turning board, a fixed direction turns the other way: dg/dt = g × ω.
    const cross = [g[1] * z - g[2] * y, g[2] * x - g[0] * z, g[0] * y - g[1] * x];
    next.forEach((v, i) => expect((v - g[i]) / dt).toBeCloseTo(cross[i], 4));
  });
  it("scales with its range settings, and stops at full scale", () => {
    const c = new Mpu6050();
    set(c, 0x6b, 0);
    set(c, 0x1b, 0x18, 0x10); // ±2000 °/s, ±8 g
    c.motion = { ...still, rollRate: 100 };
    expect(words(c, 0x3b, 7)).toEqual([0, 0, 4096, -3920, 1638, 0, 0]);
    set(c, 0x1b, 0);
    c.motion = { ...still, rollRate: 400 };
    expect(words(c, 0x43, 1)).toEqual([32767]);
    set(c, 0x6b, 0x80); // reset: back to sleep, settings gone
    expect(c.asleep).toBe(true);
    expect(c.accelRange).toBe(2);
  });
});

describe("accelerometer on the bus", () => {
  const readings = (line: string) => /pitch (-?[\d.]+)  roll (-?[\d.]+)  turning (\d+) deg\/s  (-?[\d.]+) C/.exec(line)!.slice(1).map(Number);
  const link = (d: Doc, id: string, part: string, p: string, to: string) => d.wires.push({ id, a: { part, pin: p }, b: { part: "uno", pin: to }, color: "#111111" });
  const addClock = (d: Doc) => {
    d.parts.push({ id: "rtc", type: "rtc", x: 60, y: 20, rot: 0, props: { start: "lost" } });
    [["gnd", "gnd3"], ["vcc", "5v"], ["sda", "sda"], ["scl", "scl"]].forEach(([p, to]) => link(d, `c-${p}`, "rtc", p, to));
  };
  const CLASH = "Two devices share the I²C address 0x68";

  it("gives a plain Wire sketch the angles and temperature of its sliders", () => {
    const t = boot("tilt");
    t.run(0.3);
    expect(readings(t.line)).toEqual([0, 0, 0, 25]);
    t.prop("imu", "pitch", 30);
    t.prop("imu", "roll", -45);
    t.prop("imu", "celsius", 40);
    t.run(0.21);
    expect(readings(t.line)[2]).toBeGreaterThan(50); // still on its way
    t.run(1.6);
    const [pitch, roll, turning, celsius] = readings(t.line);
    expect(pitch).toBeCloseTo(30, 0);
    expect(roll).toBeCloseTo(-45, 0);
    expect(turning).toBe(0);
    expect(celsius).toBeCloseTo(40, 1);
  });
  it("is not found with SCL loose, and moves to 0x69 with AD0 at 3.3 V", () => {
    const t = boot("tilt", (d) => unwire(d, "imu", "scl"));
    expect(titles(t.run(0.3))).toContain("The accelerometer is not on the I²C bus");
    expect(t.serial).toContain("No MPU-6050 found");
    const u = boot("tilt", (d) => link(d, "ad0", "imu", "ad0", "3v3"));
    const s = u.run(0.3);
    expect(u.serial).toContain("No MPU-6050 found"); // the sketch still calls 0x68
    expect(s.parts.imu.extra!["I²C address"]).toBe("0x69");
    expect(titles(s)).toEqual([]);
    expect(titles(boot("tilt", (d) => link(d, "ad0", "imu", "ad0", "5v")).run(0.1))).toEqual(["AD0 has too much voltage"]);
  });
  it("clashes with a clock at 0x68 until AD0 moves it, and says so", () => {
    const t = boot("tilt", addClock);
    const s = t.run(0.5);
    const w = s.warnings.find((x) => x.title === CLASH)!;
    expect(w.fix).toContain("AD0 pin to 3.3V");
    expect(readings(t.line)).not.toEqual([0, 0, 0, 25]); // two devices talking at once
    const both = (d: Doc) => { addClock(d); link(d, "ad0", "imu", "ad0", "3v3"); };
    const scan = boot("tilt", both, PREBUILT.i2cscan);
    expect(titles(scan.run(0.6))).not.toContain(CLASH);
    expect(scan.serial).toMatch(/0x68/);
    expect(scan.serial).toMatch(/0x69/);
    const clock = boot("tilt", both, PREBUILT.clock);
    clock.run(1.3);
    expect(clock.serial).toContain("2026-01-01 12:00:0");
  });

  describe.skipIf(noCompiler)("with other sketches", () => {
    it("has gyroscope readings that add up to the angle it turned", async () => {
      const t = boot("tilt", undefined, await build(`#include <Wire.h>
float angle = 0;
unsigned long last;
void setup() {
  Serial.begin(115200); Wire.begin(); Wire.setClock(400000);
  Wire.beginTransmission(0x68); Wire.write(0x6B); Wire.write(0); Wire.endTransmission();
  last = micros();
}
void loop() {
  Wire.beginTransmission(0x68); Wire.write(0x43); Wire.endTransmission(false);
  Wire.requestFrom(0x68, 2);
  int hi = Wire.read(), lo = Wire.read();
  unsigned long now = micros();
  angle += ((hi << 8) | lo) / 131.0 * (now - last) / 1e6;
  last = now;
  static int n = 0;
  if (++n % 100 == 0) Serial.println(angle);
}`));
      t.run(0.2);
      t.prop("imu", "roll", 120);
      t.run(2);
      expect(Math.abs(Number(t.line) - 120)).toBeLessThan(1);
      t.prop("imu", "roll", -30);
      t.run(2);
      expect(Math.abs(Number(t.line) + 30)).toBeLessThan(1.5);
    });
    it("reads zeros until it is woken, and the bench says why", async () => {
      const t = boot("tilt", undefined, await build(`#include <Wire.h>
void setup() { Serial.begin(9600); Wire.begin(); }
void loop() {
  Wire.beginTransmission(0x68); Wire.write(0x3F); Wire.endTransmission(false);
  Wire.requestFrom(0x68, 2);
  int hi = Wire.read(), lo = Wire.read();
  Serial.println((hi << 8) | lo); delay(50);
}`));
      const s = t.run(0.3);
      expect(t.line).toBe("0");
      expect(titles(s)).toContain("The accelerometer is asleep");
    });
  });
});

describe("soil moisture sensor", () => {
  const read = (t: ReturnType<typeof boot>, moisture: number) => {
    t.prop("soil", "moisture", moisture);
    const s = t.run(0.8);
    const [, reading, percent] = /reading (\d+)  moisture (\d+) %/.exec(t.line)!;
    return { reading: Number(reading), percent: Number(percent), led: s.parts.uno.uno!.l };
  };
  it("reads lower as the soil gets wetter, and the sketch asks for water when it is dry", () => {
    const t = boot("plant");
    for (const [moisture, reading] of [[0, 520], [50, 390], [100, 260]]) {
      const got = read(t, moisture);
      expect(Math.abs(got.reading - reading), `${moisture} %`).toBeLessThan(4);
      expect(Math.abs(got.percent - moisture)).toBeLessThan(3);
      expect(got.led).toBe(moisture < 30);
    }
  });
  it("gives the same voltage on 3.3 V, and none without power", () => {
    const t = boot("plant", (d) => { d.wires.find((w) => w.a.pin === "vcc")!.b.pin = "3v3"; });
    expect(Math.abs(read(t, 0).reading - 520)).toBeLessThan(4);
    const u = boot("plant", (d) => unwire(d, "soil", "gnd"));
    expect(titles(u.run(0.1))).toContain("Soil moisture sensor has no power");
  });
});
