/** EEPROM, the watchdog and light-strip timing, with sketches other than the bundled ones. */
import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ROOT, compile } from "../../compile-service/compile.mjs";
import { Engine, type Snapshot } from "./engine";
import type { Doc, Part } from "./model";

const part = (id: string, type: Part["type"], x: number): Part => ({ id, type, x, y: 0, rot: 0, props: {} });
async function boot(sketch: string, doc: Doc = { parts: [part("uno", "uno", 0)], wires: [] }) {
  const r = await compile(sketch);
  if (!r.ok) throw new Error(JSON.stringify(r));
  const engine = new Engine();
  engine.loadProgram((r as { hex: string }).hex);
  let text = "";
  return {
    engine,
    run(seconds: number) {
      let s!: Snapshot;
      for (let k = 0; k < Math.round(seconds / 0.01); k++) {
        s = engine.advance(doc, new Set(), 0.01);
        text += engine.takeSerial();
      }
      return { s, text };
    },
  };
}
const strip: Doc = {
  parts: [part("uno", "uno", 0), part("px", "neopixel", 400)],
  wires: [["d6", "din"], ["5v", "vcc"], ["gnd1", "gnd"]].map(([a, b]) => ({ id: a, a: { part: "uno", pin: a }, b: { part: "px", pin: b }, color: "" })),
};

describe.skipIf(!existsSync(`${ROOT}/build/core.a`))("the chip", () => {
  it("keeps what EEPROM.put wrote through a watchdog restart, and says why it restarted", async () => {
    const t = await boot(`#include <EEPROM.h>
#include <avr/wdt.h>
void setup(){
  byte why = MCUSR; MCUSR = 0; wdt_disable();
  Serial.begin(115200);
  long n = 0; EEPROM.get(100, n); if (n < 0) n = 0;
  n++; EEPROM.put(100, n);
  Serial.print(n); Serial.println(why & 8 ? "dog" : "on"); Serial.flush();
  if (n < 4) { wdt_enable(WDTO_15MS); for(;;); }
}
void loop(){}
`);
    expect(t.run(0.4).text.split("\r\n")).toEqual(["1on", "2dog", "3dog", "4dog", ""]);
  });

  it("uses the watchdog as an interrupt, and does not restart when it is patted", async () => {
    const t = await boot(`#include <avr/wdt.h>
#include <avr/interrupt.h>
volatile int n = 0;
ISR(WDT_vect){ n++; }
void setup(){ Serial.begin(115200); Serial.println("start");
  cli(); wdt_reset(); WDTCSR = _BV(WDCE)|_BV(WDE); WDTCSR = _BV(WDIE)|_BV(WDP0); sei(); // every 32 ms
  delay(200); wdt_disable(); Serial.println(n);
  wdt_enable(WDTO_30MS); for (int i=0;i<30;i++){ delay(10); wdt_reset(); } wdt_disable(); Serial.println("end"); }
void loop(){}
`);
    const lines = t.run(0.7).text.split("\r\n");
    expect(lines[0]).toBe("start");
    expect(Number(lines[1])).toBeGreaterThanOrEqual(5);
    expect(Number(lines[1])).toBeLessThanOrEqual(7);
    expect(lines.slice(2)).toEqual(["end", ""]);
  });

  it("shows colours sent with FastLED's and with other libraries' pulse lengths", async () => {
    // T0H/T1H in cycles of 62.5 ns: FastLED 4/14, Adafruit 6/13, a slow bit-bang 5/16.
    for (const [zero, one] of [[4, 14], [6, 13], [5, 16]]) {
      const nops = (n: number) => `"${"nop\\n\\t".repeat(Math.max(0, n))}"`;
      const t = await boot(`void bit1(){ PORTD |= 64; asm volatile(${nops(one - 2)}); PORTD &= ~64; asm volatile(${nops(6)}); }
void bit0(){ PORTD |= 64; asm volatile(${nops(zero - 2)}); PORTD &= ~64; asm volatile(${nops(12)}); }
void send(byte b){ for (byte m=128;m;m>>=1) if (b&m) bit1(); else bit0(); }
void setup(){ pinMode(6,OUTPUT); delay(1); cli(); for(int i=0;i<3;i++){ send(0x10+i); send(0xA5); send(0x3C); } sei(); }
void loop(){}
`, strip);
      const px = t.run(0.03).s.parts.px.pixels!;
      expect(px.slice(0, 4), `${zero}/${one}`).toEqual([[0xa5, 0x10, 0x3c], [0xa5, 0x11, 0x3c], [0xa5, 0x12, 0x3c], [0, 0, 0]]);
    }
  });
});
