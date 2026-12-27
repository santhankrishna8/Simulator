import { describe, expect, it } from "vitest";
import { Ds3231 } from "./ds3231";
import { Engine, type Snapshot } from "./engine";
import { EXAMPLES } from "./examples";
import { collides, type Doc } from "./model";
import { PREBUILT } from "./prebuilt.generated";

function boot(id: string, change?: (d: Doc) => void) {
  const doc = structuredClone(EXAMPLES.find((e) => e.id === id)!.doc);
  change?.(doc);
  const engine = new Engine();
  engine.loadProgram(PREBUILT[id]);
  let pressed = new Set<string>();
  let serial = "";
  const run = (seconds: number, each?: (s: Snapshot) => void) => {
    let s!: Snapshot;
    for (let k = 0; k < Math.round(seconds / 0.01); k++) {
      s = engine.advance(doc, pressed, 0.01);
      serial += engine.takeSerial();
      each?.(s);
    }
    return s;
  };
  return {
    doc, engine, run,
    press: (...keys: string[]) => { pressed = new Set(keys); },
    prop: (part: string, key: string, v: number | string) => { doc.parts.find((p) => p.id === part)!.props[key] = v; },
    unwire: (part: string, pin: string) => { doc.wires = doc.wires.filter((w) => ![w.a, w.b].some((e) => e.part === part && e.pin === pin)); },
    get serial() { return serial; },
  };
}
const serious = (s: Snapshot) => s.warnings.filter((w) => w.level !== "info").map((w) => w.title);

it("the new examples have clean wiring", () => {
  for (const id of ["weather", "rainbow", "codelock", "shiftcount", "clock"]) {
    const { doc } = EXAMPLES.find((e) => e.id === id)!;
    for (const p of doc.parts) expect(collides(doc, p), `${id}/${p.id}`).toBe(false);
  }
});

describe("DHT11", () => {
  it("sends its readings to the real library, and follows the sliders", () => {
    const t = boot("weather");
    const s = t.run(2.5);
    expect(t.serial).toContain("Temperature: 22.00 C   Humidity: 45.00 %");
    expect(serious(s)).toEqual([]);
    t.prop("dht", "celsius", 31);
    t.prop("dht", "humidity", 80);
    t.run(2.2);
    expect(t.serial).toContain("Temperature: 31.00 C   Humidity: 80.00 %");
  });
  it("gives no answer when its data wire is missing", () => {
    const t = boot("weather");
    t.unwire("dht", "data");
    t.run(2.6);
    expect(t.serial).toContain("No answer");
  });
  it("gives no answer without power", () => {
    const t = boot("weather");
    t.unwire("dht", "vcc");
    const s = t.run(2.6);
    expect(t.serial).toContain("No answer");
    expect(s.warnings.map((w) => w.title)).toContain("Humidity sensor has no power");
  });
});

describe("light strip", () => {
  it("shows the eight colours the library sends", () => {
    const t = boot("rainbow");
    const s = t.run(0.05);
    const px = s.parts.strip.pixels!;
    expect(px).toHaveLength(8);
    expect(px[0][0]).toBeGreaterThan(50); // the first light starts at red
    expect(px[0][1] + px[0][2]).toBeLessThan(6);
    expect(new Set(px.map(String)).size).toBe(8);
    const later = t.run(0.5).parts.strip.pixels!;
    expect(later.map(String)).not.toEqual(px.map(String)); // it moves
    expect(serious(s)).toEqual([]);
  });
  it("stays dark without its data wire", () => {
    const t = boot("rainbow");
    t.unwire("strip", "din");
    expect(t.run(0.1).parts.strip.pixels!.flat().every((v) => v === 0)).toBe(true);
  });
});

describe("keypad", () => {
  const type = (t: ReturnType<typeof boot>, keys: string) => {
    for (const k of keys) {
      t.press(`pad:${k}`);
      t.run(0.08);
      t.press();
      t.run(0.08);
    }
  };
  it("reads every key as itself", () => {
    const t = boot("codelock");
    t.run(0.05);
    type(t, "123A456B789C*0#D");
    expect([...t.serial.matchAll(/Key: (.)/g)].map((m) => m[1]).join("")).toBe("123A456B789C*0#D");
  });
  it("unlocks with the right code only", () => {
    const t = boot("codelock");
    type(t, "1235#");
    expect(t.serial).toContain("Wrong code");
    type(t, "1234#");
    expect(t.serial).toContain("Unlocked");
    expect(t.run(0.02).parts.uno.uno!.pins.d13.v).toBeGreaterThan(4);
  });
});

describe("shift register", () => {
  const seen = (s: Snapshot) => ["a", "b", "c", "d", "e", "f", "g"].map((k) => (Math.abs(s.parts[`r_${k}`].i) > 0.003 ? 1 : 0)).join("");
  it("counts on the digit", () => {
    const t = boot("shiftcount");
    const want = ["1111110", "0110000", "1101101", "1111001"];
    let s = t.run(0.25);
    expect(serious(s)).toEqual([]);
    for (const w of want) {
      expect(seen(s)).toBe(w);
      s = t.run(0.5);
    }
  });
  it("shows nothing while OE is high, and says when SRCLR holds it clear", () => {
    const t = boot("shiftcount");
    t.doc.wires = t.doc.wires.filter((w) => w.b.pin !== "8_1"); // SRCLR
    const s = t.run(0.25);
    expect(seen(s)).toBe("0000000");
    expect(s.warnings.map((w) => w.title)).toContain("The shift register is held clear");
    const u = boot("shiftcount");
    u.doc.wires.find((w) => w.b.pin === "5_2")!.b.pin = "5_1"; // OE to 5 V
    expect(seen(u.run(0.25))).toBe("0000000");
  });
  it("passes bits along to a second chip", () => {
    const t = boot("shiftcount", (d) => {
      const uno = (p: string) => ({ part: "uno", pin: p }), sr2 = (p: string) => ({ part: "sr2", pin: p });
      d.parts.push({ id: "sr2", type: "shiftreg", x: 60, y: 60, rot: 0, props: {} });
      const link = (a: { part: string; pin: string }, b: { part: string; pin: string }, i: number) => d.wires.push({ id: `x${i}`, a, b, color: "#111111" });
      [[uno("5v"), sr2("vcc")], [uno("gnd3"), sr2("gnd")], [uno("gnd3"), sr2("oe")], [uno("5v"), sr2("srclr")], [uno("d12"), sr2("srclk")], [uno("d8"), sr2("rclk")], [{ part: "sr", pin: "qhs" }, sr2("ser")]]
        .forEach(([a, b], i) => link(a, b, i));
    });
    const bits = (s: Snapshot, id: string) => s.parts[id].extra!["Outputs QH to QA"];
    let s = t.run(0.25);
    expect(bits(s, "sr")).toBe("00111111");
    for (const [first, second] of [["00000110", "00111111"], ["01011011", "00000110"], ["01001111", "01011011"]]) {
      s = t.run(0.5);
      expect([bits(s, "sr"), bits(s, "sr2")]).toEqual([first, second]);
    }
  });
});

describe("DS3231 clock", () => {
  it("gives the library this computer's time, and it advances", () => {
    const before = new Date();
    const t = boot("clock");
    t.run(3.1);
    const times = [...t.serial.matchAll(/(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d):(\d\d)/g)].map((m) => new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime());
    expect(times.length).toBeGreaterThanOrEqual(3);
    expect(Math.abs(times[0] - before.getTime())).toBeLessThan(5000);
    expect(times[2] - times[0]).toBeGreaterThanOrEqual(1000);
    expect(times[2] - times[0]).toBeLessThanOrEqual(3000);
  });
  it("reports a clock that was never set, then keeps the time it is given", () => {
    const t = boot("clock");
    t.prop("rtc", "start", "lost");
    const s = t.run(2.2);
    expect(t.serial).toContain("The clock was not set");
    expect(t.serial).toContain("2026-01-01 12:00:01");
    expect(s.parts.rtc.extra!["Time was lost"]).toBe("Yes, and the sketch has set it");
  });
  it("is not found with SDA disconnected", () => {
    const t = boot("clock");
    t.unwire("rtc", "sda");
    const s = t.run(0.3);
    expect(t.serial).toContain("No clock found");
    expect(s.warnings.map((w) => w.title)).toContain("The clock module is not on the I²C bus");
  });
  it("understands 12-hour times and rolls over into a leap day", () => {
    const c = new Ds3231(true);
    const write = (...bytes: number[]) => {
      c.start();
      c.connect(true);
      bytes.forEach((b) => c.write(b));
      c.stop();
    };
    write(0, 0x59, 0x59, 0x40 | 0x20 | 0x11, 3, 0x28, 0x02, 0x24); // 11:59:59 PM, 28 February 2024
    expect(c.text()).toBe("2024-02-28 23:59:59");
    c.advance(1);
    expect(c.text()).toBe("2024-02-29 00:00:00");
  });
});
