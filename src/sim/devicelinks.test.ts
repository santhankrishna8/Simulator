/** Exact-timing devices when the wiring is unusual, or changes while the simulation runs. */
import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ROOT, compile } from "../../compile-service/compile.mjs";
import { Engine, type Snapshot } from "./engine";
import type { Doc, Part } from "./model";

const part = (id: string, type: Part["type"], props: Part["props"] = {}, x = 0): Part => ({ id, type, x, y: 0, rot: 0, props });
/** Wires written as "uno.d2 sr.ser". */
function bench(parts: Part[], wires: string[]): Doc {
  return {
    parts: parts.map((p, i) => ({ ...p, x: i * 400 })),
    wires: wires.map((w) => {
      const [a, b] = w.split(" ").map((e) => ({ part: e.slice(0, e.lastIndexOf(".")), pin: e.slice(e.lastIndexOf(".") + 1) }));
      return { id: w, a, b, color: "#111111" };
    }),
  };
}
const unwire = (doc: Doc, id: string) => { doc.wires = doc.wires.filter((w) => w.id !== id); };

async function boot(doc: Doc, sketch?: string) {
  const engine = new Engine();
  if (sketch) {
    const r = await compile(sketch);
    if (!r.ok) throw new Error(JSON.stringify(r));
    engine.loadProgram((r as { hex: string }).hex);
  }
  let pressed = new Set<string>();
  let serial = "";
  return {
    engine,
    press: (...keys: string[]) => { pressed = new Set(keys); },
    run(seconds: number) {
      let s!: Snapshot;
      for (let k = 0; k < Math.round(seconds / 0.01); k++) {
        s = engine.advance(doc, pressed, 0.01);
        serial += engine.takeSerial();
      }
      return s;
    },
    take() { const t = serial; serial = ""; return t; },
  };
}
const waiting = (s: Snapshot, id = "sr") => s.parts[id].extra!["Waiting in the register"];
const shown = (s: Snapshot, id = "sr") => s.parts[id].extra!["Outputs QH to QA"];

describe("a shift register worked by hand, with no Arduino", () => {
  const doc = () => bench(
    [part("bat", "batteryAA2"), part("sr", "shiftreg"), part("sr2", "shiftreg"), part("clk", "button"), part("lat", "button"), part("r1", "resistor", { ohms: 10_000 }), part("r2", "resistor", { ohms: 10_000 })],
    [
      ...["sr", "sr2"].flatMap((s) => [`bat.pos ${s}.vcc`, `bat.neg ${s}.gnd`, `bat.neg ${s}.oe`, `bat.pos ${s}.srclr`, `clk.b1 ${s}.srclk`, `lat.b1 ${s}.rclk`]),
      "bat.pos sr.ser", "sr.qhs sr2.ser", "bat.pos clk.a1", "bat.pos lat.a1", "clk.b1 r1.a", "r1.b bat.neg", "lat.b1 r2.a", "r2.b bat.neg",
    ],
  );
  it("works from 3 V, and passes bits on to the next chip", async () => {
    const t = await boot(doc());
    t.run(0.02);
    const click = (b: string) => { t.press(b); t.run(0.02); t.press(); return t.run(0.02); };
    for (let i = 0; i < 8; i++) click("clk");
    expect(waiting(t.run(0.01))).toBe("11111111");
    expect(waiting(t.run(0.01), "sr2")).toBe("00000000");
    click("clk");
    const s = click("lat");
    expect(shown(s)).toBe("11111111");
    expect(shown(s, "sr2")).toBe("00000001");
  });
});

describe.skipIf(!existsSync(`${ROOT}/build/core.a`))("with real sketches", () => {
  const SR = ["uno.5v sr.vcc", "uno.gnd1 sr.gnd", "uno.gnd1 sr.oe", "uno.d2 sr.ser", "uno.d3 sr.srclk", "uno.d4 sr.rclk"];
  const SHIFT = (body: string, setup = "") => `void setup(){ pinMode(2,OUTPUT); pinMode(3,OUTPUT); pinMode(4,OUTPUT); Serial.begin(115200); ${setup} }\nvoid loop(){ ${body} }\n`;

  it("notices an input that is unplugged, or moved to a pin that is already low", async () => {
    const doc = bench([part("uno", "uno"), part("sr", "shiftreg")], [...SR, "uno.d5 sr.srclr"]);
    const t = await boot(doc, SHIFT("digitalWrite(4,LOW); shiftOut(2,3,MSBFIRST,0xA5); digitalWrite(4,HIGH); delay(5);", "pinMode(5,OUTPUT); digitalWrite(5,HIGH); pinMode(6,OUTPUT);"));
    expect(shown(t.run(0.05))).toBe("10100101");
    unwire(doc, "uno.d5 sr.srclr");
    expect(shown(t.run(0.05))).toBe("00000000");
    doc.wires.push(...bench([], ["uno.5v sr.srclr"]).wires);
    expect(shown(t.run(0.05))).toBe("10100101");
    unwire(doc, "uno.5v sr.srclr");
    doc.wires.push(...bench([], ["uno.d6 sr.srclr"]).wires);
    expect(shown(t.run(0.05))).toBe("00000000");
  });

  it("knows the state of its inputs again after being deleted and brought back", async () => {
    const doc = bench([part("uno", "uno"), part("sr", "shiftreg")], [...SR, "uno.5v sr.srclr"]);
    const t = await boot(doc, SHIFT("digitalWrite(4,LOW); shiftOut(2,3,MSBFIRST,0xA5); digitalWrite(4,HIGH); delay(5);"));
    t.run(0.05);
    const all = { ...doc };
    doc.parts = doc.parts.filter((p) => p.id !== "sr");
    doc.wires = [];
    t.run(0.05);
    Object.assign(doc, all);
    expect(shown(t.run(0.05))).toBe("10100101");
  });

  it("follows a button on a wire that the sketch only listens to", async () => {
    // SRCLK comes from a button with a pull-down. The sketch reads the same button on D7.
    const doc = bench([part("uno", "uno"), part("sr", "shiftreg"), part("b", "button"), part("r", "resistor", { ohms: 10_000 })],
      ["uno.5v sr.vcc", "uno.gnd1 sr.gnd", "uno.gnd1 sr.oe", "uno.5v sr.srclr", "uno.5v sr.ser", "uno.5v b.a1", "b.b1 sr.srclk", "b.b1 r.a", "r.b uno.gnd1", "b.b1 uno.d7"]);
    const t = await boot(doc, "void setup(){ pinMode(7,INPUT); }\nvoid loop(){}\n");
    t.run(0.05);
    for (let i = 0; i < 3; i++) { t.press("b"); t.run(0.03); t.press(); t.run(0.03); }
    expect(waiting(t.run(0.01))).toBe("00000111");
  });

  it("chains through a wire the sketch also reads", async () => {
    const doc = bench([part("uno", "uno"), part("sr", "shiftreg"), part("sr2", "shiftreg")],
      [...SR, "uno.5v sr.srclr", "uno.5v sr2.vcc", "uno.gnd1 sr2.gnd", "uno.gnd1 sr2.oe", "uno.5v sr2.srclr", "uno.d3 sr2.srclk", "uno.d4 sr2.rclk", "sr.qhs sr2.ser", "sr.qhs uno.d8"]);
    const t = await boot(doc, SHIFT("digitalWrite(4,LOW); shiftOut(2,3,MSBFIRST,0xA5); shiftOut(2,3,MSBFIRST,0x3C); digitalWrite(4,HIGH); delay(5);", "pinMode(8,INPUT);"));
    const s = t.run(0.05);
    expect([shown(s), shown(s, "sr2")]).toEqual(["00111100", "10100101"]);
  });

  it("copies the old bits when the latch and shift clocks are one wire, as the datasheet says", async () => {
    const doc = bench([part("uno", "uno"), part("sr", "shiftreg")], ["uno.5v sr.vcc", "uno.gnd1 sr.gnd", "uno.gnd1 sr.oe", "uno.5v sr.srclr", "uno.5v sr.ser", "uno.d3 sr.srclk", "uno.d3 sr.rclk"]);
    const t = await boot(doc, "void setup(){ pinMode(3,OUTPUT); for(int i=0;i<3;i++){ digitalWrite(3,HIGH); digitalWrite(3,LOW);} }\nvoid loop(){}\n");
    const s = t.run(0.05);
    expect([waiting(s), shown(s)]).toEqual(["00000111", "00000011"]);
  });

  it("gives a second chip the outputs again when OE is switched back on", async () => {
    // Bits change while OE is high, so the outputs' new levels must be told to the pin that reads them.
    const doc = bench([part("uno", "uno"), part("sr", "shiftreg"), part("sr2", "shiftreg")],
      ["uno.5v sr.vcc", "uno.gnd1 sr.gnd", "uno.5v sr.srclr", "uno.d2 sr.ser", "uno.d3 sr.srclk", "uno.d4 sr.rclk", "uno.d5 sr.oe",
        "uno.5v sr2.vcc", "uno.gnd1 sr2.gnd", "uno.gnd1 sr2.oe", "uno.5v sr2.srclr", "sr.qa sr2.ser", "uno.d6 sr2.srclk"]);
    const t = await boot(doc, SHIFT("delay(1000);", "pinMode(5,OUTPUT); pinMode(6,OUTPUT); digitalWrite(5,HIGH); shiftOut(2,3,MSBFIRST,1); digitalWrite(4,HIGH); delay(2); digitalWrite(5,LOW); delay(2); digitalWrite(6,HIGH);"));
    expect(waiting(t.run(0.05), "sr2")).toBe("00000001");
  });

  it("lets the circuit pull a keypad wire down", async () => {
    // A row wired to ground and one column on a pin with a pull-up: a simple four-button pad.
    const doc = bench([part("uno", "uno"), part("pad", "keypad")], ["uno.gnd1 pad.r1", "uno.d2 pad.c1"]);
    const t = await boot(doc, "void setup(){ Serial.begin(115200); pinMode(2,INPUT_PULLUP); }\nvoid loop(){ Serial.print(digitalRead(2)); delay(5); }\n");
    t.run(0.05);
    expect(t.take()).toMatch(/1$/);
    t.press("pad:1");
    t.run(0.05);
    expect(t.take()).toMatch(/0000$/);
    t.press();
    t.run(0.05);
    expect(t.take()).toMatch(/1111$/);
  });

  it("reads several keys at once with getKeys, and columns that are only let go", async () => {
    const pins = ["r1", "r2", "r3", "r4", "c1", "c2", "c3", "c4"].map((p, i) => `uno.d${i + 2} pad.${p}`);
    const doc = bench([part("uno", "uno"), part("pad", "keypad")], pins);
    const t = await boot(doc, `#include <Keypad.h>
char k[4][4]={{'1','2','3','A'},{'4','5','6','B'},{'7','8','9','C'},{'*','0','#','D'}}; byte r[4]={2,3,4,5}, c[4]={6,7,8,9};
Keypad kp(makeKeymap(k), r, c, 4, 4);
void setup(){ Serial.begin(115200); }
void loop(){ if (kp.getKeys()) { for (int i=0;i<LIST_MAX;i++) if (kp.key[i].stateChanged && kp.key[i].kstate==PRESSED) Serial.print(kp.key[i].kchar); } }
`);
    t.run(0.05);
    t.press("pad:1", "pad:9");
    t.run(0.08);
    expect([...t.take()].sort().join("")).toBe("19");
    // By hand, with no library, and columns released to a pull-up rather than driven high.
    const u = await boot(doc, `void setup(){ Serial.begin(115200); for(int i=2;i<10;i++) pinMode(i,INPUT_PULLUP); }
void loop(){ for(int c=6;c<10;c++){ pinMode(c,OUTPUT); digitalWrite(c,LOW); for(int r=2;r<6;r++) Serial.print(digitalRead(r)); pinMode(c,INPUT_PULLUP);} Serial.println(); delay(3); }
`);
    u.press("pad:5");
    u.run(0.05);
    const rows = u.take().trim().split("\r\n").slice(2, -1);
    expect(new Set(rows)).toEqual(new Set(["1111101111111111"]));
  });

  it("two sensors on one pin garble each other, and an unpowered one does not disturb the other", async () => {
    const wires = ["uno.d2 a.data", "uno.d2 b.data", "uno.5v a.vcc", "uno.gnd1 a.gnd", "uno.gnd1 b.gnd"];
    const sketch = "#include <DHT.h>\nDHT d(2,DHT11);\nvoid setup(){ Serial.begin(115200); d.begin(); }\nvoid loop(){ delay(100); Serial.println(d.readTemperature(false,true),0); }\n";
    const make = (more: string[]) => bench([part("uno", "uno"), part("a", "dht11", { celsius: 21, humidity: 40 }), part("b", "dht11", { celsius: 42, humidity: 40 })], [...wires, ...more]);
    const one = await boot(make([]), sketch);
    one.run(0.8);
    expect(one.take()).toMatch(/^(21\r\n)+$/);
    const two = await boot(make(["uno.5v b.vcc"]), sketch);
    two.run(0.8);
    expect(two.take()).not.toMatch(/21|42/);
  });

  it("accepts part ids with dots and colons in them", async () => {
    const doc = bench([part("u.n:o", "uno"), part("s.r:x", "dht11", { celsius: 30, humidity: 40 })], ["u.n:o.d2 s.r:x.data", "u.n:o.5v s.r:x.vcc", "u.n:o.gnd1 s.r:x.gnd"]);
    const t = await boot(doc, "#include <DHT.h>\nDHT d(2,DHT11);\nvoid setup(){ Serial.begin(115200); d.begin(); }\nvoid loop(){ delay(100); Serial.println(d.readTemperature(false,true),0); }\n");
    t.run(0.4);
    expect(t.take()).toMatch(/^30/);
  });
});
