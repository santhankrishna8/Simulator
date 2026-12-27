import { describe, expect, it } from "vitest";
import { SKETCHES } from "@/sim/sketches.mjs";
import { readSketch, sketchFileName } from "./file";
import { tidy } from "./format";

describe("tidy up", () => {
  it.each(Object.entries(SKETCHES))("leaves the bundled sketch %s as it is", (_, code) => {
    expect(tidy(code)).toBe(code);
  });

  it.each(Object.entries(SKETCHES))("puts back %s's indentation, changing nothing else", (_, code) => {
    const flat = code.split("\n").map((l) => l.trimStart()).join("\n");
    const out = tidy(flat);
    expect(out.replace(/^ +/gm, "")).toBe(flat);
    expect(tidy(out)).toBe(out);
    expect(out).toBe(code);
  });

  it("indents by nesting", () => {
    expect(tidy("void loop() {\nif (a) {\nb();   \n} else {\n        c();\n}\n\t\tswitch (x) {\ncase 1:\nd();\nbreak;\n}\n}\n")).toBe(
      "void loop() {\n  if (a) {\n    b();\n  } else {\n    c();\n  }\n  switch (x) {\n    case 1:\n      d();\n      break;\n  }\n}\n",
    );
  });

  it("leaves the inside of a block comment alone, and copes with half-typed code", () => {
    const art = "/*\n   +--+\n      |\n*/\nvoid setup() {\n}\n";
    expect(tidy(art)).toBe(art);
    expect(tidy("void loop() {\nif (a) {\nb(")).toContain("if (a) {");
    expect(tidy("")).toBe("");
  });

  it("handles a long sketch", () => {
    const long = `void setup() {\n${"digitalWrite(3, HIGH);\n".repeat(2000)}}\n`;
    expect(tidy(long)).toBe(`void setup() {\n${"  digitalWrite(3, HIGH);\n".repeat(2000)}}\n`);
  });
});

describe("sketch files", () => {
  it("names the file after the project", () => {
    expect(sketchFileName("Lesson: Blink")).toBe("Lesson_Blink.ino");
    expect(sketchFileName("Café №1 / test")).toBe("Cafe_No1_test.ino");
    expect(sketchFileName("…")).toBe("sketch.ino");
  });
  it("reads a sketch and turns other files away", () => {
    expect(readSketch("\uFEFFvoid setup() {}\r\nvoid loop() {}\r\n")).toEqual({ ok: true, code: "void setup() {}\nvoid loop() {}\n" });
    expect(readSketch("  \n").ok).toBe(false);
    expect(readSketch("PK\0\0").ok).toBe(false);
    expect(readSketch("x".repeat(60_001)).ok).toBe(false);
  });
});
