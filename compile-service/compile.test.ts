import { chmodSync, existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ROOT, checkSource, compile, findPrototypes, parseDiagnostics, prepare, rulePaths, run } from "./compile.mjs";

describe("sketch preparation", () => {
  it("declares functions that are used before they are defined", () => {
    const out = prepare("int led = 13;\nvoid setup() { blink(); }\nvoid loop() {}\nvoid blink() { }\n");
    expect(out).toContain("void setup();");
    expect(out).toContain("void blink();");
    // Prototypes land before the first function, after the user's globals, and line numbers are restored.
    expect(out.indexOf("int led = 13;")).toBeLessThan(out.indexOf("void setup();"));
    expect(out).toMatch(/#line 2 "sketch\.ino"\nvoid setup\(\)/);
  });

  it("ignores braces and parentheses in comments, strings and macros", () => {
    const src = '#define X(a) { a }\n// void fake() {\nconst char* s = "void nope() {";\nvoid real(int a) { /* } */ }\n';
    expect(findPrototypes(src).protos).toEqual(["void real(int a);"]);
  });

  it("does not turn control flow or structs into prototypes", () => {
    const src = "struct P { int x; };\nvoid f() { if (1) { } for (;;) { } }\n";
    expect(findPrototypes(src).protos).toEqual(["void f();"]);
  });
});

describe("source checks", () => {
  it("allows library includes", () => {
    expect(checkSource("#include <Servo.h>\nvoid setup(){}\nvoid loop(){}")).toBeNull();
    expect(checkSource("#include <avr/pgmspace.h> // flash\nvoid setup(){}")).toBeNull();
  });

  it("rejects ways of reading host files", () => {
    for (const bad of ['#include "/etc/passwd"', "#include </etc/passwd>", "#include <../../etc/passwd>", 'asm(".incbin \\"/etc/passwd\\"");', "#include_next <x.h>"]) {
      expect(checkSource(`${bad}\nvoid setup(){}`), bad).not.toBeNull();
    }
  });

  it("rejects empty and oversized sketches", () => {
    expect(checkSource("   ")).not.toBeNull();
    expect(checkSource("x".repeat(70_000))).not.toBeNull();
  });
});

describe("compiler messages", () => {
  it("parses gcc output and hides the temp directory", () => {
    const log = "/tmp/sketch-1/sketch.cpp: In function 'void setup()':\nsketch.ino:3:1: error: expected ';' before '}' token\n/tmp/sketch-1/lib/x.h:9:2: warning: unused\n";
    expect(parseDiagnostics(log, "/tmp/sketch-1")).toEqual([
      { file: "sketch.ino", line: 3, column: 1, severity: "error", message: "expected ';' before '}' token" },
      { file: "x.h", line: 9, column: 2, severity: "warning", message: "unused" },
    ]);
  });
});

// These need avr-gcc and the prebuilt core; they are skipped where the toolchain is not installed.
describe.skipIf(!existsSync(`${ROOT}/build/core.a`))("avr-gcc", () => {
  it("compiles a sketch to a hex file within the Uno's limits", async () => {
    const r = await compile("void setup(){ pinMode(13, OUTPUT); }\nvoid loop(){ digitalWrite(13, !digitalRead(13)); delay(250); }\n");
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.hex.startsWith(":")).toBe(true);
      expect(r.flash).toBeGreaterThan(500);
      expect(r.flash).toBeLessThan(2000);
    }
  });

  it("reports the line of a syntax error", async () => {
    const r = await compile("void setup() {\n  pinMode(13, OUTPUT)\n}\nvoid loop() {}\n");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.diagnostics[0]).toMatchObject({ file: "sketch.ino", line: 3, severity: "error" });
  });

  it("explains running out of RAM", async () => {
    const r = await compile("char big[3000];\nvoid setup(){ big[0]=1; }\nvoid loop(){ big[1]++; }\n");
    expect(r.ok).toBe(false);
    if (!r.ok) expect((r.diagnostics[0] as { message: string }).message).toMatch(/Not enough RAM/);
  });

  it("links the LiquidCrystal library", async () => {
    const r = await compile('#include <LiquidCrystal.h>\nLiquidCrystal lcd(12, 11, 5, 4, 3, 2);\nvoid setup(){ lcd.begin(16, 2); lcd.print("hi"); }\nvoid loop(){}\n');
    expect(r.ok).toBe(true);
  });

  it("links the Servo library", async () => {
    const r = await compile("#include <Servo.h>\nServo s;\nvoid setup(){ s.attach(9); }\nvoid loop(){ s.write(90); }\n");
    expect(r.ok).toBe(true);
  });

  it("links the Stepper library", async () => {
    const r = await compile("#include <Stepper.h>\nStepper m(2048, 8, 10, 9, 11);\nvoid setup(){ m.setSpeed(10); }\nvoid loop(){ m.step(1); }\n");
    expect(r.ok, JSON.stringify(r)).toBe(true);
  });

  it("accepts library includes written with quotes", async () => {
    const r = await compile('#include "Servo.h"\nServo s;\nvoid setup(){ s.attach(9); }\nvoid loop(){}\n');
    expect(r.ok).toBe(true);
  });

  it("links the sensor, light strip, keypad and clock libraries", async () => {
    const sketches = [
      "#include <DHT.h>\nDHT dht(2, DHT11);\nvoid setup(){ dht.begin(); }\nvoid loop(){ dht.readTemperature(); }\n",
      "#include <Adafruit_NeoPixel.h>\nAdafruit_NeoPixel s(8, 6);\nvoid setup(){ s.begin(); s.show(); }\nvoid loop(){}\n",
      "#include <Keypad.h>\nchar k[1][1]={{'1'}}; byte r[1]={2}, c[1]={3};\nKeypad kp(makeKeymap(k), r, c, 1, 1);\nvoid setup(){}\nvoid loop(){ kp.getKey(); }\n",
      "#include <RTClib.h>\nRTC_DS3231 rtc;\nvoid setup(){ rtc.begin(); rtc.now(); }\nvoid loop(){}\n",
    ];
    for (const s of await Promise.all(sketches.map((x) => compile(x)))) expect(s.ok, JSON.stringify(s)).toBe(true);
  }, 60_000);

  it("explains a header that does not exist", async () => {
    const r = await compile('#include "local.h"\nvoid setup(){}\nvoid loop(){}\n');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.diagnostics[0]).toMatchObject({ line: 1, message: expect.stringMatching(/not available here/) });
  });

  describe("never reads files from the machine it runs on", () => {
    const secret = path.join(mkdtempSync(path.join(tmpdir(), "canary-")), "secret.txt");
    // Run as root, the compiler drops to another user; it must be the checks that stop it, not that.
    chmodSync(path.dirname(secret), 0o755);
    writeFileSync(secret, "CANARY_TOKEN=supersecret\n#CANARY_TOKEN supersecret\n");
    const rest = "\nvoid setup(){}\nvoid loop(){}\n";
    const asm = (text: string) => `__attribute__((used)) void f(){ asm(${text}); }\nvoid setup(){ f(); }\nvoid loop(){}\n`;
    const attempts: Record<string, string> = {
      "a plain include": `#include "${secret}"${rest}`,
      "a digraph": `%:include "${secret}"${rest}`,
      "a comment before the #": `/**/#include "${secret}"${rest}`,
      "a split line": `#\\\ninclude "${secret}"${rest}`,
      "a macro for the name": `#define X "${secret}"\n#/**/include X${rest}`,
      "a relative path": `/**/#include "${path.relative(path.join(tmpdir(), "x"), secret)}"${rest}`,
      "a file inside /proc": `/**/#include "/proc/self/environ"${rest}`,
      "a split .incbin": asm(`".inc" "bin \\"${secret}\\""`),
      "a split .include": asm(`".inc" "lude \\"${secret}\\""`),
      "an upper-case .INCBIN": asm(`".INC" "BIN \\"${secret}\\""`),
      "an assembler macro": asm(`".mac" "ro m a b\\n.\\\\a\\\\b \\"${secret}\\"\\n.endm\\nm inc bin"`),
      "the assembler's other dialect": asm(`".mri 1\\n inc" "bin \\"${secret}\\""`),
      "a raw string": asm(`R"(.inc)" "bin \\"${secret}\\""`),
    };
    for (const [how, sketch] of Object.entries(attempts)) {
      it(how, async () => {
        const r = await compile(sketch);
        expect(r.ok, JSON.stringify(r).slice(0, 300)).toBe(false);
        expect(JSON.stringify(r)).not.toMatch(/supersecret|CANARY|PATH=/);
      });
    }

    it("a #line that pretends the sketch is that file, so an error would quote it", async () => {
      const r = await compile(`#line 1 "${secret}"\nint x = nope;${rest}`);
      expect(r.ok).toBe(false);
      expect(JSON.stringify(r)).not.toMatch(/supersecret|CANARY_/);
    });

    it("still allows ordinary inline assembly", async () => {
      expect((await compile('void setup(){}\nvoid loop(){ asm volatile("nop"); }\n')).ok).toBe(true);
    });
  });
});

describe("limits on the compiler", () => {
  it("stops the programs a tool started, not only the tool, when time is up", async () => {
    const t = Date.now();
    // The sleep holds the output open, so this waits for it unless it is stopped as well.
    const r = await run("sh", ["-c", "sleep 20 & wait"], tmpdir(), Date.now());
    expect(Date.now() - t).toBeLessThan(10_000);
    expect(r.code).not.toBe(0);
  }, 30_000);

  it.skipIf(!existsSync(`${ROOT}/build/core.a`))("ends a sketch that asks for endless memory, disk or a second compiler", async () => {
    const asm = (text: string) => `void setup(){ asm(${text}); }\nvoid loop(){}\n`;
    const attempts = [
      '/**/#include "/dev/zero"\nvoid setup(){}\nvoid loop(){}\n',
      asm('".space 3000000000"'),
      asm('".rept 2000000000\\nnop\\n.endr"'),
    ];
    for (const s of attempts) expect((await compile(s)).ok, s).toBe(false);
    // A fake link-time-optimisation section, whose options the linker would hand to another compiler run.
    const lto = await compile(asm(`".section .gnu.lto_.opts,\\"e\\",@progbits\\n.ascii \\"'-mmcu=atmega328p'\\\\0\\"\\n.section .gnu.lto_.decls.1,\\"e\\",@progbits\\n.byte 1\\n.comm __gnu_lto_slim,1,1\\n.text"`));
    expect(JSON.stringify(lto)).not.toContain("lto-wrapper");
  }, 60_000);

  it("copes with a library name that every JavaScript object has", async () => {
    // Only a comment, so not an include at all.
    await expect(compile("// #include <constructor>\nvoid setup(){}\nvoid loop(){}\n")).resolves.toBeTruthy();
  });
});

describe("make rules", () => {
  it("lists every file, including names with spaces and dollars", () => {
    expect(rulePaths("sketch.o: sketch.cpp /a/b.h \\\n /c/with\\ space.h /d/$$x.h\n")).toEqual(["sketch.cpp", "/a/b.h", "/c/with space.h", "/d/$x.h"]);
  });
});
