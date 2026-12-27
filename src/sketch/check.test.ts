import { describe, expect, it } from "vitest";
import { LESSONS, solutionChain } from "@/lessons";
import { add, breadboard, doc, hole, part, pin, wire } from "@/lessons/author";
import { EXAMPLES } from "@/sim/examples";
import type { Doc } from "@/sim/model";
import { SKETCHES } from "@/sim/sketches.mjs";
import { checkSketch } from "./check";
import { Sketch } from "./parse";

const rules = (code: string, bench: Doc | null = null) => checkSketch(code, bench).map((h) => h.rule);
/** A sketch with this in loop() and this in setup(). */
const sketch = (loop: string, setup = "", top = "") => `${top}\nvoid setup() {\n${setup}\n}\n\nvoid loop() {\n${loop}\n}\n`;

describe("stays quiet on good sketches", () => {
  it.each(Object.entries(SKETCHES))("bundled sketch %s", (_, code) => {
    expect(checkSketch(code)).toEqual([]);
  });

  it.each(EXAMPLES.filter((e) => e.sketch).map((e) => [e.id, e] as const))("example %s with its bench", (_, e) => {
    expect(checkSketch(e.sketch!, e.doc)).toEqual([]);
  });

  it.each(LESSONS.filter((l) => l.track === "arduino").map((l) => [l.id, l] as const))("lesson %s, start to finish", (_, lesson) => {
    const chain = solutionChain(lesson);
    expect(checkSketch(chain.at(-1)!.code, chain.at(-1)!.doc)).toEqual([]);
    // On the way, the sketch and the bench may be a step apart. Nothing else may be reported.
    for (const s of chain) expect(rules(s.code, s.doc).filter((r) => r !== "unused-wire" && r !== "unwired-pin")).toEqual([]);
  });

  it.each([
    ["a function's answer stored and tested", sketch("int c;\nif (c = Serial.read()) { Serial.print(c); }\nwhile ((c = Serial.read()) > 0) {}", "Serial.begin(9600);")],
    ["an assignment in its own brackets", sketch("int a; int b = 1;\nif ((a = b)) { a++; }")],
    ["a variable declared in the if", sketch("if (int n = analogRead(A0)) { delay(n); }")],
    ["comparisons of every kind", sketch("int a = analogRead(A0);\nif (a == 1 || a >= 2 || a <= 3 || a != 4) a = 5;")],
    ["mistakes inside comments", sketch("// if (a = 5);\n/* Serial.println(1); delay(60 * 1000); analogWrite(4, 1); */")],
    ["mistakes inside strings", sketch('Serial.println("if (a = 5); analogWrite(4, 1); // no \\" quote");', "Serial.begin(9600);")],
    ["waiting for the serial port", sketch("", "Serial.begin(9600);\nwhile (!Serial);")],
    ["stopping for good", sketch("for (;;);")],
    ["waiting for a pin", sketch("while (digitalRead(2) == HIGH);\nwhile (digitalRead(2) == LOW) ;\nSerial.println(1);", "Serial.begin(9600);")],
    ["a do-while followed by a block", sketch("int i = 0;\ndo { i++; } while (i < 3);\n{ i = 0; }")],
    ["an empty if with an else", sketch("if (digitalRead(2)) ; else delay(1);")],
    ["pinMode in a loop over an array", sketch("digitalWrite(leds[1], HIGH);", "for (int i = 0; i < 3; i++) pinMode(leds[i], OUTPUT);", "int leds[] = {2, 3, 4};")],
    ["pinMode in a helper", sketch("digitalWrite(7, HIGH);", "out(7);", "void out(int p) { pinMode(p, OUTPUT); }")],
    ["pinMode in a macro", sketch("digitalWrite(7, HIGH);", "OUT(7);", "#define OUT(p) pinMode(p, OUTPUT)")],
    ["pins set up through the registers", sketch("digitalWrite(7, HIGH);", "DDRD |= 1 << 7;")],
    ["pinMode counting through pins", sketch("digitalWrite(4, HIGH);", "for (int p = 2; p <= 8; p++) { pinMode(p, OUTPUT); }")],
    ["analogWrite with no pinMode, which it does itself", sketch("analogWrite(9, 10); digitalWrite(9, LOW);")],
    ["a pin chosen while running", sketch("p = p + 1; digitalWrite(p, HIGH); analogWrite(p, 3);", "", "int p = 2;")],
    ["the same name for another variable", sketch("int led = analogRead(A0) / 100; analogWrite(led, 5);", "", "const int led = 4;")],
    ["begin in a helper", sketch("Serial.println(1);", "start();", "void start() { Serial.begin(9600); }")],
    ["long multiplication", sketch("delay(60UL * 1000); delay(1000L * 60 * 5); delay((unsigned long)60 * 1000); delay(30 * 1000);")],
    ["code that is switched off", `#if 0\nvoid x() { Serial.println(1); if (a = 1); }\n#else\n#endif\n${sketch("")}`],
    ["a short delay beside a button", sketch("if (digitalRead(2) == LOW) { digitalWrite(8, HIGH); delay(3000); }\ndelay(50);", "pinMode(8, OUTPUT);")],
    ["a flag set in an interrupt", sketch("if (hit) { delay(100); hit = false; }", "attachInterrupt(digitalPinToInterrupt(2), onHit, FALLING);", "volatile bool hit = false;\nvoid onHit() { hit = true; }")],
    ["interrupt numbers", sketch("", "attachInterrupt(0, onHit, FALLING);", "void onHit() {}")],
    ["nothing at all", ""],
    ["half-typed code", "void setup() {\n  pinMode(13, OUT"],
  ])("%s", (_, code) => {
    expect(checkSketch(code)).toEqual([]);
  });

  it("never throws, however far a sketch has been typed", () => {
    for (const code of Object.values(SKETCHES)) for (let i = 0; i < code.length; i += 37) checkSketch(code.slice(0, i));
  });
});

describe("finds common mistakes", () => {
  it.each([
    ["assign-in-if", sketch("if (a = 5) { a = 0; }", "", "int a;")],
    ["assign-in-if", sketch("if (a = 5 && b) { a = 0; }", "", "int a, b;")],
    ["assign-in-if", sketch("if (b && a = 5) { a = 0; }", "", "int a, b;")],
    ["assign-in-if", sketch("if (digitalRead(2) = HIGH) { delay(1); }")],
    ["assign-in-if", sketch("while (a = 1) { delay(1); }", "", "int a;")],
    ["compare-statement", sketch("a == 5;", "", "int a;")],
    ["stray-semicolon", sketch("if (digitalRead(2)); { delay(1); }")],
    ["stray-semicolon", sketch("if (digitalRead(2)); // press\n  delay(1);")],
    ["stray-semicolon", sketch("for (int i = 0; i < 5; i++);\n{\n  delay(1);\n}")],
    ["stray-semicolon", sketch("  for (int i = 0; i < 5; i++);\n    delay(1);")],
    ["stray-semicolon", sketch("while (digitalRead(2) == LOW); /* wait */ {\n  delay(1);\n}")],
    ["no-pinmode", sketch("digitalWrite(13, HIGH);")],
    ["no-pinmode", sketch("digitalWrite(LED, HIGH);", "", "#define LED 7 // the light")],
    ["no-pinmode", sketch("digitalWrite(led, HIGH);", "pinMode(6, OUTPUT);", "const int led = 7;")],
    ["no-pinmode", sketch("shiftOut(11, 12, MSBFIRST, 5);", "pinMode(12, OUTPUT);")],
    ["no-pwm", sketch("analogWrite(4, 100);")],
    ["no-pwm", sketch("analogWrite(A0, 100);")],
    ["no-pwm", sketch("analogWrite(9, 100);", "s.attach(5);", "#include <Servo.h>\nServo s;")],
    ["no-pwm", sketch("tone(8, 440); analogWrite(3, 100);")],
    ["no-serial-begin", sketch("Serial.println(1);")],
    ["no-serial-begin", sketch("Serial.println(1);", "// Serial.begin(9600);")],
    ["delay-in-interrupt", sketch("", "attachInterrupt(digitalPinToInterrupt(2), hit, FALLING);", "void hit() { delay(10); }")],
    ["delay-in-interrupt", sketch("", "attachInterrupt(digitalPinToInterrupt(2), hit, FALLING);", "void rest() { delay(10); }\nvoid hit() { rest(); }")],
    ["delay-in-interrupt", sketch("", "", "ISR(TIMER1_COMPA_vect) { delay(10); }")],
    ["interrupt-pin", sketch("", "attachInterrupt(2, hit, FALLING);", "void hit() {}")],
    ["interrupt-pin", sketch("", "attachInterrupt(digitalPinToInterrupt(4), hit, FALLING);", "void hit() {}")],
    ["slow-loop", sketch("if (digitalRead(2) == LOW) digitalWrite(8, HIGH);\ndelay(600);\ndigitalWrite(8, LOW);\ndelay(600);", "pinMode(8, OUTPUT);")],
    ["serial-pins", sketch("Serial.println(1);", "Serial.begin(9600);\npinMode(1, OUTPUT);")],
    ["overflow", sketch("delay(60 * 1000);")],
    ["overflow", sketch("delay(MINUTES * 1000);", "", "const int MINUTES = 5 * 60;")],
  ])("%s", (rule, code) => {
    expect(rules(code)).toEqual([rule]);
  });

  it("points at the right line and explains it", () => {
    const [h] = checkSketch("void setup() {}\nvoid loop() {\n  int a = 1;\n  if (a = 5) { }\n}\n");
    expect(h.line).toBe(4);
    expect(h.message).toContain("if (a == 5)");
  });

  it("reports several lines for the mistakes in one sketch, in order", () => {
    expect(rules(sketch("if (a = 1) digitalWrite(3, HIGH);\nSerial.print(a);", "", "int a;"))).toEqual(["assign-in-if", "no-pinmode", "no-serial-begin"]);
  });
});

describe("compares the sketch with the bench", () => {
  const uno = () => part("uno", "uno", -33, 0, { power: "usb" });
  const led = (signal: string) => add(doc([breadboard(), uno()]), [part("r1", "resistor", 5, 12), part("led1", "led", 9, 11)], [wire(pin("uno", signal), hole(5, 14), "#000")]);
  const blink = (n: string) => sketch(`digitalWrite(${n}, HIGH);`, `pinMode(${n}, OUTPUT);`);

  it("is happy when they match", () => {
    expect(rules(blink("7"), led("d7"))).toEqual([]);
    expect(rules(sketch("analogRead(0);"), led("a0"))).toEqual([]);
  });

  it("says when a pin leads nowhere, and when a wired pin is not used", () => {
    const hints = checkSketch(blink("8"), led("d7"));
    expect(hints.map((h) => h.rule)).toEqual(["unwired-pin", "unused-wire"]);
    expect(hints[0].message).toContain("pin 8");
    expect(hints[1].message).toContain("Resistor");
    expect(hints[1].line).toBeUndefined();
  });

  it("counts a wire to a hole with nothing else in it as nowhere", () => {
    const d = add(led("d7"), [], [wire(pin("uno", "d8"), hole(25, 14), "#000")]);
    expect(rules(sketch("digitalWrite(8, HIGH); digitalWrite(7, HIGH);", "pinMode(8, OUTPUT); pinMode(7, OUTPUT);"), d)).toEqual(["unwired-pin"]);
  });

  it("knows pin 13 has a light of its own, and that A0 may be left open for randomSeed", () => {
    expect(rules(sketch("digitalWrite(13, HIGH); digitalWrite(7, HIGH);", "pinMode(13, OUTPUT); pinMode(7, OUTPUT); randomSeed(analogRead(A0));"), led("d7"))).toEqual([]);
  });

  it("says nothing on a bare board, without a board, or before the sketch uses a pin", () => {
    expect(rules(blink("8"), doc([breadboard(), uno()]))).toEqual([]);
    expect(rules(blink("8"), doc([breadboard(), part("r1", "resistor", 5, 12)]))).toEqual([]);
    expect(rules(sketch(""), led("d7"))).toEqual([]);
  });

  it("does not claim a pin is unused when it cannot tell", () => {
    expect(rules(sketch("digitalWrite(pick(), HIGH); digitalWrite(13, LOW);", "pinMode(13, OUTPUT); pinMode(pick(), OUTPUT);", "int pick() { return 7; }"), led("d7"))).toEqual([]);
    expect(rules(sketch("digitalWrite(13, LOW);", "pinMode(13, OUTPUT);", "#include <Mystery.h>"), led("d7"))).toEqual([]);
  });

  it("reads the pins given to libraries", () => {
    const top = "#include <DHT.h>\n#define DHTPIN 4\n#define DHTTYPE DHT11\nDHT dht(DHTPIN, DHTTYPE);";
    expect(rules(sketch("dht.readTemperature();", "dht.begin();", top), led("d4"))).toEqual([]);
    expect(rules(sketch("dht.readTemperature();", "dht.begin();", top), led("d5"))).toEqual(["unwired-pin", "unused-wire"]);
  });
});

describe("reading a sketch", () => {
  const value = (expr: string, top = "") => {
    const sk = new Sketch(`${top}\nint x = ${expr};`);
    return sk.value(sk.variables.at(-1)!.init)?.n ?? null;
  };
  it("works out constants", () => {
    expect(value("0x3C")).toBe(60);
    expect(value("B101")).toBe(5);
    expect(value("(A0 + 2) * 2")).toBe(32);
    expect(value("PIN", "#define PIN (LED)\n#define LED LED_BUILTIN")).toBe(13);
    expect(value("PIN", "#ifdef X\n#define PIN 3\n#else\n#define PIN 4\n#endif")).toBeNull();
    expect(value("n", "int n = 4; void f() { n = 5; }")).toBeNull();
    expect(value("60 * 1000")).toBeNull();
  });
  it("finds functions, variables and their comments", () => {
    const sk = new Sketch("// Shows a digit.\nvoid show(int digit, bool on) {}\nconst int led = 13;  // the light\nint a, b[3];\n");
    expect(sk.functions[0]).toMatchObject({ name: "show", signature: "void show(int digit, bool on)", params: ["int digit", "bool on"], comment: "Shows a digit." });
    expect(sk.variables.find((v) => v.name === "led")).toMatchObject({ type: "int", text: "const int led = 13", comment: "the light" });
    expect(sk.variables.find((v) => v.name === "b")!.isArray).toBe(true);
  });
});
