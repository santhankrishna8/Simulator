import { existsSync } from "node:fs";
import { CompletionContext } from "@codemirror/autocomplete";
import { cpp } from "@codemirror/lang-cpp";
import { EditorState } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import { compile, ROOT } from "../../compile-service/compile.mjs";
import { complete, helpAt } from "./complete";
import { FUNCTIONS, HEADERS, insertText, LIBRARIES, plainText, SNIPPETS, toSnippet, type Doc } from "./docs";

/** The sketch with the cursor where the | is. */
function at(marked: string) {
  const pos = marked.indexOf("|");
  return { state: EditorState.create({ doc: marked.replace("|", ""), extensions: [cpp()] }), pos };
}
const suggest = (marked: string, explicit = false) => {
  const { state, pos } = at(marked);
  return complete(new CompletionContext(state, pos, explicit));
};
const labels = (marked: string, explicit = false) => suggest(marked, explicit)?.options.map((o) => o.label) ?? [];
const help = (marked: string) => {
  const { state, pos } = at(marked);
  return helpAt(state, pos)?.help ?? null;
};

describe("suggestions", () => {
  it("offers the language, and the sketch's own names first", () => {
    const code = "#define LED 7\nconst int ledPin = 13;\nvoid show(int digit, bool on) {}\nvoid loop() {\n  l|\n}\n";
    const names = labels(code);
    for (const n of ["digitalWrite", "HIGH", "for", "Servo", "ledPin", "show", "LED"]) expect(names).toContain(n);
    expect(names).not.toContain("loop"); // there is one already
    expect(names).not.toContain("digit"); // only exists inside show()
    expect(names.filter((n) => n === "ledPin")).toHaveLength(1);
    const boost = (n: string) => suggest(code)!.options.find((o) => o.label === n)!.boost ?? 0;
    expect(boost("ledPin")).toBeGreaterThan(boost("digitalWrite"));
  });

  it("offers what an object can do, by what it is", () => {
    expect(labels("void setup() { Serial.| }")).toEqual(expect.arrayContaining(["begin", "println", "available"]));
    expect(labels("#include <Servo.h>\nServo arm;\nvoid setup() { arm.at| }")).toEqual(expect.arrayContaining(["attach", "write"]));
    expect(labels("void setup() { mystery.| }")).toEqual([]);
  });

  it("offers libraries in an #include", () => {
    expect(labels("#include <|")).toContain("Servo.h");
    expect(labels("#include <Ser|>")).toContain("Servo.h");
  });

  it("stays out of comments, strings, numbers and blank space", () => {
    for (const code of ["// digi|", "/* digi| */", 'void f() { Serial.print("digi|"); }', "int a = 12|;", "int a = 1.|;", "void f() { | }"]) expect(labels(code)).toEqual([]);
    expect(labels("void f() { | }", true)).toContain("digitalWrite"); // asked for with Ctrl+Space
  });
});

describe("help over a word", () => {
  it("explains the language and libraries", () => {
    expect(help("void f() { digital|Write(3, HIGH); }")).toMatchObject({ sig: "digitalWrite(pin, value)", params: { value: "HIGH for on, LOW for off" } });
    expect(help("void f() { Serial.pri|ntln(3); }")!.info).toContain("new line");
    expect(help("Servo arm;\nvoid f() { arm.wri|te(3); }")!.info).toContain("angle");
    expect(help("#incl|ude <Servo.h>\n")!.info).toContain("library");
  });
  it("shows where the sketch's own names come from", () => {
    expect(help("const int led = 13; // the red one\nvoid f() { digitalWrite(le|d, HIGH); }")).toEqual({ sig: "const int led = 13", info: "the red one", note: "Line 1" });
    expect(help("// Flash once.\nvoid flash(int ms) {}\nvoid f() { fla|sh(3); }")).toEqual({ sig: "void flash(int ms)", info: "Flash once.", note: "Line 2" });
  });
  it("says nothing in comments and strings, or about names it does not know", () => {
    expect(help("// digital|Write")).toBeNull();
    expect(help('void f() { print("digital|Write"); }')).toBeNull();
    expect(help("void f() { wob|ble(); }")).toBeNull();
    expect(help("void f() { other.wri|te(); }")).toBeNull();
  });
});

describe("templates", () => {
  it("numbers the fields and keeps their text", () => {
    expect(toSnippet("for (int ${i} = 0; ${i} < ${10}; ${i}++) {\n\t${}\n}")).toBe("for (int ${1:i} = 0; ${1:i} < ${2:10}; ${1:i}++) {\n\t${0}\n}");
    expect(toSnippet("map(${value}, ${0}, ${0})")).toBe("map(${1:value}, ${2:0}, ${3:0})");
    expect(insertText({ name: "delay", kind: "function", sig: "delay(ms)", info: "" })).toBe("delay(${ms})");
  });
});

/* Everything suggested must exist and compile, or it teaches something wrong. */
describe.skipIf(!existsSync(ROOT))("the compiler accepts what is suggested", () => {
  const SAMPLE: Record<string, string> = {
    text: '"a"', other: '"a"', find: '"a"', with: '"b"', end: "'\\n'", key: "'5'", c: "'5'", pattern: "rows", settings: "SPISettings(1000000, MSBFIRST, SPI_MODE0)",
    variable: "number", time: "DateTime(2026, 1, 1, 0, 0, 0)", voltage: "SSD1306_SWITCHCAPVCC", function: "onChange", interrupt: "0", mode: "CHANGE", type: "DEFAULT",
    bitOrder: "MSBFIRST", x: "number",
  };
  const HEAD = "int number = 1;\nbyte rows[8];\nvoid onChange() {}\n";
  const call = (d: Doc) => {
    const inside = /\((.*)\)$/.exec(d.sig)![1];
    if (inside.startsWith('"')) return `Serial.print(${d.sig})`;
    return `${d.name}(${inside ? inside.split(", ").map((p) => SAMPLE[p] ?? "1").join(", ") : ""})`;
  };
  const ok = async (code: string) => {
    const r = await compile(code);
    expect(r.ok ? [] : (r as { diagnostics: unknown[]; log: string }).diagnostics, code).toEqual([]);
    expect(r.ok).toBe(true);
  };

  it("functions", () => ok(`${HEAD}void setup() {\n${FUNCTIONS.map((d) => `  ${call(d)};`).join("\n")}\n}\nvoid loop() {}\n`), 60_000);

  it("snippets", () => ok(`int variable;\nbool condition;\n${SNIPPETS.map((s) => {
    const t = plainText(s.insert);
    if (s.name === "setup") return `${t.replace("{", "{\n  if (condition) {}")}\n`;
    if (s.name === "loop") return "";
    return `void try_${s.name}() {\n${s.name === "else" ? "if (condition) {}\n" : ""}${t}\n}\n`;
  }).join("")}void loop() {}\n`), 60_000);

  it.each(Object.entries(LIBRARIES).filter(([n]) => n !== "DateTime"))("%s", async (name, lib) => {
    const includes = lib.header ? `${name === "Adafruit_SSD1306" ? "#include <Adafruit_GFX.h>\n" : ""}#include <${lib.header}>\n` : "";
    // The declaration it suggests must work as it stands.
    const declared = lib.ready ? "" : name === "String" ? "String text;" : plainText(insertText(lib.doc));
    const object = lib.ready ? name : name === "String" ? "text" : /(\w+)\s*(?:\(|;|=)/.exec(declared)![1];
    const keypad = name === "Keypad" ? "const byte ROWS = 1, COLS = 1;\nchar keys[1][1] = {{'1'}};\nbyte rowPins[1] = {2}, colPins[1] = {3};\n" : "";
    const members = lib.members.map((d) => `  ${object}.${call(d)};`).join("\n");
    const more = name === "RTC_DS3231"
      ? `  char pattern[] = "hh:mm";\n  DateTime now = rtc.now();\n${LIBRARIES.DateTime.members.map((d) => `  now.${call(d).replace('"a"', "pattern")};`).join("\n")}\n`
      : "";
    await ok(`${includes}${HEAD}${keypad}${declared}\nvoid setup() {\n${members}\n${more}}\nvoid loop() {}\n`);
  }, 60_000);

  it("every header", () => ok(`${Object.keys(HEADERS).map((h) => `#include <${h}>`).join("\n")}\nvoid setup() {}\nvoid loop() {}\n`), 60_000);
});
