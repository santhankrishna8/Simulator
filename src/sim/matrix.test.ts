import { describe, expect, it } from "vitest";
import { buildGuide } from "@/build/guide";
import type { Snapshot } from "./engine";
import { CPU_HZ, Mcu, parseHex } from "./mcu";
import { Matrix8x8 } from "./max7219";
import { bench, exampleDoc, hasCompiler, hexOf, runExample, serious, titles } from "./outputs-bench";

const picture = (s: Snapshot, id = "mx") => s.parts[id].matrix!.rows.map((r) => r.toString(2).padStart(8, "0"));
const BIG_HEART = ["01100110", "11111111", "11111111", "11111111", "01111110", "00111100", "00011000", "00000000"];

/** The module alone. */
function chip() {
  const m = new Matrix8x8({ cycles: () => 0, schedule: () => {}, drive: (pin, level) => { m.outputs[pin] = level; } });
  const power = (vcc: number) => m.step({ v: () => 0, dt: 0.001, vcc, amps: () => 0, backlightAmps: 0 });
  power(5);
  const send = (reg: number, value: number, bits = 16) => {
    m.input("cs", false);
    for (let i = bits - 1; i >= 0; i--) {
      m.input("din", !!((((reg << 8) | value) >> i) & 1));
      m.input("clk", true);
      m.input("clk", false);
    }
    m.input("cs", true);
  };
  return { m, send, power, rows: () => m.live().matrix!.rows, level: () => m.live().matrix!.level };
}

describe("MAX7219", () => {
  it("starts asleep and dark with one row in use, as in the datasheet", () => {
    const c = chip();
    c.send(1, 0xff);
    c.send(2, 0xff);
    expect(c.rows()).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
    expect(c.m.warnings()[0].title).toMatch(/asleep/);
    c.send(12, 1);
    expect(c.rows()).toEqual([255, 0, 0, 0, 0, 0, 0, 0]);
    expect(c.m.warnings()[0].title).toMatch(/Only 1 of/);
    c.send(11, 7);
    expect(c.rows()).toEqual([255, 255, 0, 0, 0, 0, 0, 0]);
    expect(c.m.warnings()).toEqual([]);
    c.send(12, 0); // shutdown keeps the picture
    expect(c.rows()[0]).toBe(0);
    c.send(12, 1);
    expect(c.rows()[0]).toBe(255);
  });
  it("sets brightness and current, and lights everything for a display test", () => {
    const c = chip();
    c.send(11, 7);
    c.send(12, 1);
    c.send(10, 0);
    const dim = c.level();
    c.send(10, 15);
    expect(c.level() / dim).toBeCloseTo(31, 5);
    c.send(12, 0);
    c.send(15, 1); // the test works even in shutdown
    expect(c.rows().every((r) => r === 255)).toBe(true);
    expect(5 / c.m.load()).toBeGreaterThan(0.3);
    expect(5 / c.m.load()).toBeLessThan(0.34);
  });
  it("decodes digits on the rows that ask for it", () => {
    const c = chip();
    c.send(11, 7);
    c.send(12, 1);
    c.send(9, 0b01);
    c.send(1, 0x85); // 5 with its point
    c.send(2, 0x05);
    expect(c.rows().slice(0, 2)).toEqual([0x80 | 0x5b, 0x05]);
  });
  it("keeps only the last 16 bits, and forgets everything without power", () => {
    const c = chip();
    c.send(11, 7);
    c.send(12, 1);
    c.send(0x501, 0x3c, 24);
    expect(c.rows()[0]).toBe(0x3c);
    c.power(0);
    c.power(5);
    expect(c.rows()[0]).toBe(0);
    expect(c.m.live().extra!.State).toMatch(/Asleep/);
  });
});

describe("LED matrix on the bench", () => {
  it("the example beats a heart and winks", () => {
    const t = runExample("matrixicons");
    const seen = new Set<string>();
    const bad = new Set<string>();
    t.run(3.6, (s) => {
      seen.add(picture(s).join("\n"));
      s.warnings.forEach((w) => bad.add(w.title));
    });
    expect(seen).toContain(BIG_HEART.join("\n"));
    expect(seen.size).toBeGreaterThanOrEqual(4);
    expect(seen.size).toBeLessThan(12); // four pictures, and perhaps a row or two caught half way
    bad.delete("The LED matrix is asleep"); // only before the sketch starts
    expect([...bad]).toEqual([]);
  });
  it("stays dark and explains itself with a wire missing", () => {
    for (const p of ["cs", "clk", "din"]) {
      const t = runExample("matrixicons");
      t.unwire("mx", p);
      const s = t.run(0.8);
      expect(s.parts.mx.matrix!.rows.every((r) => r === 0), p).toBe(true);
      expect(titles(s), p).toContain("The LED matrix is asleep");
    }
    const t = runExample("matrixicons");
    t.unwire("mx", "gnd");
    expect(titles(t.run(0.3))).toContain("LED matrix has no power");
  });
  it("is in the build guide", () => {
    expect(buildGuide(exampleDoc("matrixicons")).bom.map((b) => b.name)).toContain("MAX7219 8×8 LED matrix module");
  });

  it.skipIf(!hasCompiler)("two chained modules work with the SPI library at full speed", async () => {
    const hex = await hexOf(`#include <SPI.h>
void both(byte reg, byte a, byte b) {
  digitalWrite(10, LOW);
  SPI.transfer(reg); SPI.transfer(b);   // passes through to the second module
  SPI.transfer(reg); SPI.transfer(a);
  digitalWrite(10, HIGH);
}
void setup() {
  pinMode(10, OUTPUT);
  SPI.begin();
  SPI.beginTransaction(SPISettings(8000000, MSBFIRST, SPI_MODE0));
  both(9, 0, 0); both(11, 7, 7); both(10, 8, 1); both(12, 1, 1);
  for (int i = 0; i < 8; i++) both(i + 1, 1 << i, 0x80 >> i);
}
void loop() {}`);
    const doc = exampleDoc("matrixicons");
    doc.parts.push({ id: "m2", type: "matrix8x8", x: 60, y: 60, rot: 0, props: {} });
    const link = (a: [string, string], b: string) => doc.wires.push({ id: `x${b}`, a: { part: a[0], pin: a[1] }, b: { part: "m2", pin: b }, color: "#111111" });
    link(["uno", "5v"], "vcc");
    link(["uno", "gnd3"], "gnd");
    link(["mx", "dout"], "din");
    link(["uno", "d10"], "cs");
    link(["uno", "d13"], "clk");
    const s = bench(doc, hex).run(0.1);
    expect(s.parts.mx.matrix!.rows).toEqual([1, 2, 4, 8, 16, 32, 64, 128]);
    expect(s.parts.m2.matrix!.rows).toEqual([128, 64, 32, 16, 8, 4, 2, 1]);
    expect(s.parts.mx.extra!.Brightness).toBe("8 of 15");
    expect(s.parts.m2.extra!.Brightness).toBe("1 of 15");
    expect(serious(s)).toEqual([]);
  });
});

describe.skipIf(!hasCompiler)("the chip's SPI hardware", () => {
  it("clocks every mode and bit order out of pins 11 and 13, and reads pin 12", async () => {
    const hex = await hexOf(`#include <SPI.h>
void setup() {
  Serial.begin(115200);
  SPI.begin();
  byte modes[] = { SPI_MODE0, SPI_MODE1, SPI_MODE2, SPI_MODE3 };
  for (int m = 0; m < 4; m++) for (int lsb = 0; lsb < 2; lsb++) {
    SPI.beginTransaction(SPISettings(1000000, lsb ? LSBFIRST : MSBFIRST, modes[m]));
    digitalWrite(10, LOW);
    byte got = SPI.transfer(0xB4);
    digitalWrite(10, HIGH);
    SPI.endTransaction();
    Serial.println(got, HEX);
  }
  SPI.end();
  digitalWrite(13, HIGH);
}
void loop() {}`);
    const m = new Mcu(parseHex(hex));
    let mosi = false, clock = false, selected = false;
    let rises: boolean[] = [], falls: boolean[] = [], times: number[] = [];
    const bytes: { rises: string; falls: string; idle: boolean; period: number }[] = [];
    const bits = (b: boolean[]) => b.map(Number).join("");
    m.onPin = (pin, level) => {
      if (pin === 10) {
        if (selected && level) bytes.push({ rises: bits(rises), falls: bits(falls), idle: clock, period: (times[times.length - 1] - times[0]) / 7 });
        selected = !level;
        rises = []; falls = []; times = [];
      }
      if (pin === 13) {
        clock = level;
        if (selected) {
          (level ? rises : falls).push(mosi);
          if (level) times.push(m.cycles);
        }
      }
      if (pin === 11) {
        mosi = level;
        m.setInput(12, level); // MOSI wired back to MISO
      }
    };
    m.run(CPU_HZ / 20);
    expect(bytes).toHaveLength(8);
    bytes.forEach((b, i) => {
      const mode = i >> 1;
      const sampled = mode === 0 || mode === 3 ? b.rises : b.falls;
      expect(sampled, `mode ${mode}`).toBe(i & 1 ? "00101101" : "10110100");
      expect(b.idle).toBe(mode >= 2);
      expect(Math.abs(b.period - 16)).toBeLessThan(1);
    });
    expect(new TextDecoder().decode(m.takeOutput()).trim().split(/\s+/)).toEqual(new Array(8).fill("B4"));
    expect(m.pinMode(13)).toBe("high"); // the sketch has its pin back after SPI.end()
  });

  it("makes pin 12 an input, and gives up the bus if pin 10 is an input held low", async () => {
    const hex = await hexOf(`void setup() {
  pinMode(12, OUTPUT); pinMode(10, OUTPUT);
  SPCR = _BV(SPE) | _BV(MSTR);
  delay(5);
  pinMode(10, INPUT);
  SPDR = 1;
}
void loop() {}`);
    const m = new Mcu(parseHex(hex));
    m.run(CPU_HZ / 500);
    expect(m.pinMode(12)).toBe("input");
    expect(m.cpu.data[0x4c] & 0x10).toBe(0x10);
    m.run(CPU_HZ / 100);
    expect(m.cpu.data[0x4c] & 0x10).toBe(0);
    expect(m.cpu.data[0x4d] & 0x80).toBe(0x80);
  });
});
