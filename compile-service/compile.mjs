// Compiles an Arduino sketch for the Uno with avr-gcc and the official Arduino core.
// Pure Node, no dependencies. Used by server.mjs and by the prebuild script.
import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { chown, mkdir, open, rm, writeFile } from "node:fs/promises";
import { constants, existsSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

export const ROOT = process.env.ARDUINO_ROOT ?? "/opt/arduino";
export const FLASH_MAX = 32256; // Uno flash minus the bootloader
export const RAM_MAX = 2048;
const MAX_SOURCE = 60_000;
const TIMEOUT_MS = 25_000;
const MAX_LOG = 200_000;
/** Most memory (KB) and most written to one file (512-byte blocks) for each compiler process. */
const MAX_MEMORY_KB = 1_000_000;
const MAX_FILE_BLOCKS = 65_536;
/**
 * When the service runs as root (as in its Docker image), the compiler runs as this user instead,
 * so a sketch that finds a hole in it still cannot read the service's own secrets.
 */
const COMPILER_UID = Number(process.env.COMPILER_UID ?? 65534);
const dropTo = process.getuid?.() === 0 && COMPILER_UID > 0 ? { uid: COMPILER_UID, gid: COMPILER_UID } : null;

const LIBRARIES = {
  "Wire.h": "Wire",
  "SPI.h": "SPI",
  "EEPROM.h": "EEPROM",
  "SoftwareSerial.h": "SoftwareSerial",
  "Servo.h": "Servo",
  "LiquidCrystal.h": "LiquidCrystal",
  "Adafruit_SSD1306.h": "Adafruit_SSD1306",
  "Adafruit_GFX.h": "Adafruit_GFX",
  "gfxfont.h": "Adafruit_GFX",
  "Adafruit_I2CDevice.h": "Adafruit_BusIO",
  "Adafruit_SPIDevice.h": "Adafruit_BusIO",
  "Adafruit_BusIO_Register.h": "Adafruit_BusIO",
  "DHT.h": "DHT_sensor_library",
  "DHT_U.h": "DHT_sensor_library",
  "Adafruit_Sensor.h": "Adafruit_Sensor",
  "Adafruit_NeoPixel.h": "Adafruit_NeoPixel",
  "Keypad.h": "Keypad",
  "RTClib.h": "RTClib",
  "Stepper.h": "Stepper",
};

// Libraries that use others: including one brings the rest.
const DEPENDS = {
  Adafruit_SSD1306: ["Adafruit_GFX", "Wire", "SPI"],
  Adafruit_GFX: ["Adafruit_BusIO", "Wire", "SPI"],
  Adafruit_BusIO: ["Wire", "SPI"],
  DHT_sensor_library: ["Adafruit_Sensor"],
  RTClib: ["Adafruit_BusIO", "Wire", "SPI"],
};

function withDependencies(libs) {
  const all = new Set();
  const visit = (l) => {
    if (all.has(l)) return;
    all.add(l);
    for (const d of DEPENDS[l] ?? []) visit(d);
  };
  libs.forEach(visit);
  return [...all];
}

const MCU = "atmega328p";
const COMMON = [
  `-mmcu=${MCU}`, "-DF_CPU=16000000L", "-DARDUINO=10819", "-DARDUINO_AVR_UNO", "-DARDUINO_ARCH_AVR",
  `-I${ROOT}/cores/arduino`, `-I${ROOT}/variants/standard`,
];
const CXXFLAGS = ["-c", "-Os", "-w", "-std=gnu++11", "-fpermissive", "-fno-exceptions", "-ffunction-sections", "-fdata-sections", "-fno-threadsafe-statics", "-fno-diagnostics-show-caret", ...COMMON];

/* ---------- source checks and preprocessing ---------- */

const INCLUDE_OK = /^#\s*include\s*(?:<([A-Za-z0-9_]+(?:\/[A-Za-z0-9_]+)*\.(?:h|hpp))>|"([A-Za-z0-9_]+(?:\/[A-Za-z0-9_]+)*\.(?:h|hpp))")\s*(?:\/\/.*|\/\*.*\*\/\s*)?$/;

const EMBED = "Embedding files is not allowed in the simulator.";

/**
 * Catch the obvious ways to pull in another file, with a helpful line number. This is for people,
 * not for security: text can always be disguised. What actually holds is in compile(), which looks
 * at the files the preprocessor really opened and at the assembly the compiler really produced.
 */
export function checkSource(src) {
  if (typeof src !== "string" || !src.trim()) return { line: 1, message: "The sketch is empty." };
  if (src.length > MAX_SOURCE) return { line: 1, message: `The sketch is longer than ${MAX_SOURCE} characters.` };
  const lines = src.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (/^#\s*include/.test(t) && !INCLUDE_OK.test(t)) {
      return { line: i + 1, message: 'Only library includes like #include <Servo.h> are supported here. Put all your code in this one file.' };
    }
    if (/incbin|\.include|include_next|#\s*import\b/.test(t)) {
      return { line: i + 1, message: EMBED };
    }
  }
  return null;
}

/** Files the compiler may open: the Arduino core and libraries, avr-gcc's own headers, and the sketch. */
let toolchainDirs;
async function allowedDirs(cwd, deadline) {
  if (!toolchainDirs) {
    const probe = await run("avr-g++", ["-E", "-v", "-x", "c++", "/dev/null", "-o", "/dev/null"], cwd, deadline);
    const list = /search starts here:\n([\s\S]*?)End of search list/.exec(probe.out)?.[1] ?? "";
    const dirs = [...list.matchAll(/^ (\/.+)$/gm)].map((m) => m[1]);
    if (!dirs.length) throw new Error("cannot find avr-gcc's header folders");
    toolchainDirs = [ROOT, ...dirs].filter((d) => existsSync(d)).map((d) => realpathSync(d) + path.sep);
  }
  return toolchainDirs;
}

/** Paths in a make rule such as "sketch.o: a.h b\\ c.h \\", resolved to real files. */
export function rulePaths(rule) {
  return rule.slice(rule.indexOf(":") + 1).replace(/\\\r?\n/g, " ").match(/(?:\\.|[^\s\\])+/g)?.map((p) => p.replace(/\\(.)/g, "$1").replace(/\$\$/g, "$")) ?? [];
}

/**
 * Assembler commands that read files, or that build other commands out of pieces. Searched for
 * in the compiler's output, after every macro and split string has been put together.
 */
const ASM_READS = /\.\s*(?:incbin|include|macro|altmacro|irpc?|mri)\b/i;

/** Replace comments, strings and preprocessor lines with spaces, keeping every offset. */
function blank(src) {
  const out = src.split("");
  let i = 0;
  const n = src.length;
  const wipe = (a, b) => { for (let k = a; k < b; k++) if (out[k] !== "\n") out[k] = " "; };
  while (i < n) {
    const c = src[i], d = src[i + 1];
    if (c === "/" && d === "/") { let j = i; while (j < n && src[j] !== "\n") j++; wipe(i, j); i = j; }
    else if (c === "/" && d === "*") { let j = src.indexOf("*/", i + 2); j = j < 0 ? n : j + 2; wipe(i, j); i = j; }
    else if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < n && src[j] !== c) { if (src[j] === "\\") j++; j++; }
      wipe(i + 1, Math.min(j, n)); i = j + 1;
    } else if (c === "#" && /^\s*$/.test(src.slice(src.lastIndexOf("\n", i - 1) + 1, i))) {
      let j = i;
      while (j < n && !(src[j] === "\n" && src[j - 1] !== "\\")) j++;
      wipe(i, j); i = j;
    } else i++;
  }
  return out.join("");
}

const NOT_FUNCTION = /^(?:if|for|while|switch|else|do|struct|class|enum|union|namespace|typedef|template|extern|return)\b/;

/**
 * Arduino lets you call a function before it is defined. Collect the signatures
 * of the sketch's top-level functions so they can be declared up front.
 */
export function findPrototypes(src) {
  const text = blank(src);
  const protos = [];
  let depth = 0, paren = 0, start = 0, firstFn = -1;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "(") paren++;
    else if (c === ")") paren--;
    else if (c === "{" && paren === 0) {
      if (depth === 0) {
        const head = text.slice(start, i);
        const trimmed = head.trim();
        const m = /^([\s\S]*?\b([A-Za-z_]\w*)\s*)\(([\s\S]*)\)\s*(?:const\s*)?$/.exec(trimmed);
        if (m && !NOT_FUNCTION.test(trimmed) && !/[=]/.test(trimmed.slice(0, trimmed.indexOf("("))) && !/\boperator\b/.test(trimmed) && !m[3].includes("=") && /\s/.test(m[1].trim())) {
          const offset = start + head.indexOf(trimmed);
          if (firstFn < 0) firstFn = offset;
          protos.push(original(src, offset, trimmed.length) + ";");
        }
      }
      depth++;
      if (depth === 1) start = i + 1;
    } else if (c === "}") {
      depth = Math.max(0, depth - 1);
      if (depth === 0) start = i + 1;
    } else if (c === ";" && depth === 0 && paren === 0) start = i + 1;
  }
  return { protos, firstFn };
}
const original = (src, at, len) => src.slice(at, at + len);

export function prepare(src) {
  const { protos, firstFn } = findPrototypes(src);
  const head = '#include <Arduino.h>\n#line 1 "sketch.ino"\n';
  if (firstFn < 0 || !protos.length) return head + src;
  const line = src.slice(0, firstFn).split("\n").length;
  return head + src.slice(0, firstFn) + `\n${protos.join("\n")}\n#line ${line} "sketch.ino"\n` + src.slice(firstFn);
}

/* ---------- running tools ---------- */

/** Read a file a tool just wrote, refusing to follow a link to somewhere else. */
async function readOwn(file) {
  const f = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    return await f.readFile("utf8");
  } finally {
    await f.close();
  }
}

const LIMITED = `ulimit -v ${MAX_MEMORY_KB}; ulimit -f ${MAX_FILE_BLOCKS}; exec "$@"`;

/**
 * Run a tool with a cap on time, memory and file size: a sketch can ask for all three without end.
 * It gets a process group of its own, because avr-gcc is only a front for the programs that do the
 * work, and stopping it alone would leave those running.
 */
export function run(cmd, args, cwd, deadline) {
  return new Promise((resolve) => {
    const p = spawn("/bin/sh", ["-c", LIMITED, "sh", cmd, ...args], { cwd, detached: true, stdio: ["ignore", "pipe", "pipe"], env: { PATH: process.env.PATH, LANG: "C", TMPDIR: cwd }, ...dropTo });
    let out = "";
    const add = (d) => {
      if (out.length < MAX_LOG) out += d;
    };
    const kill = setTimeout(() => {
      try {
        process.kill(-p.pid, "SIGKILL");
      } catch {
        /* it has just ended by itself */
      }
    }, Math.max(1000, deadline - Date.now()));
    p.stdout.on("data", add);
    p.stderr.on("data", add);
    p.on("error", (e) => { clearTimeout(kill); resolve({ code: -1, out: String(e) }); });
    p.on("close", (code) => { clearTimeout(kill); resolve({ code, out }); });
  });
}

export function parseDiagnostics(log, dir) {
  const diags = [];
  const clean = log.split(dir).join(".");
  for (const m of clean.matchAll(/^(?:\.\/)?([\w./-]+?):(\d+):(?:(\d+):)?\s*(fatal error|error|warning):\s*(.+)$/gm)) {
    const file = m[1];
    diags.push({
      file: file.endsWith("sketch.ino") ? "sketch.ino" : path.basename(file),
      line: Number(m[2]),
      column: m[3] ? Number(m[3]) : 1,
      severity: m[4] === "warning" ? "warning" : "error",
      message: m[5].trim(),
    });
  }
  return diags;
}

function sizes(out) {
  let text = 0, data = 0, bss = 0;
  for (const m of out.matchAll(/^\.(text|data|bss)\s+(\d+)/gm)) {
    if (m[1] === "text") text = Number(m[2]);
    if (m[1] === "data") data = Number(m[2]);
    if (m[1] === "bss") bss = Number(m[2]);
  }
  return { flash: text + data, ram: data + bss };
}

const cache = new Map();

/** @returns {Promise<{ok:true,hex:string,flash:number,ram:number,ms:number}|{ok:false,diagnostics:object[],log:string}>} */
export async function compile(source) {
  const bad = checkSource(source);
  if (bad) return { ok: false, diagnostics: [{ file: "sketch.ino", line: bad.line, column: 1, severity: "error", message: bad.message }], log: "" };

  const key = createHash("sha256").update(source).digest("hex");
  if (cache.has(key)) return { ...cache.get(key), cached: true };

  const t0 = Date.now();
  const deadline = t0 + TIMEOUT_MS;
  const dir = path.join(realpathSync(tmpdir()), `sketch-${randomUUID()}`);
  await mkdir(dir, { recursive: true, mode: 0o700 });
  if (dropTo) await chown(dir, dropTo.uid, dropTo.gid);
  try {
    await writeFile(path.join(dir, "sketch.cpp"), prepare(source), { mode: 0o644 });
    const libs = withDependencies([...new Set([...source.matchAll(/#\s*include\s*[<"]([^>"\n]+)[>"]/g)].filter((m) => Object.hasOwn(LIBRARIES, m[1])).map((m) => LIBRARIES[m[1]]))]);
    // Wire pulls in nothing else, but libraries may include one another.
    const incs = libs.flatMap((l) => {
      const base = existsSync(path.join(ROOT, "libraries", l, "src")) ? path.join(ROOT, "libraries", l, "src") : path.join(ROOT, "libraries", l);
      return [`-I${base}`, ...(existsSync(path.join(base, "utility")) ? [`-I${path.join(base, "utility")}`] : [])];
    });

    const refuse = (message) => ({ ok: false, diagnostics: [{ file: "sketch.ino", line: 1, column: 1, severity: "error", message }], log: "" });
    const compilerFailed = (out) => {
      const diagnostics = parseDiagnostics(out, dir);
      return { ok: false, diagnostics: diagnostics.length ? diagnostics : [{ file: "sketch.ino", line: 1, column: 1, severity: "error", message: out.split("\n")[0] || "Compiler failed." }], log: out.split(dir).join(".").slice(0, 4000) };
    };

    // 1. Which files does the sketch really open? Nothing is reported from a run that opened others,
    //    because an error message can quote the file it is about.
    const flags = CXXFLAGS.filter((f) => f !== "-c");
    const deps = await run("avr-g++", [...flags, ...incs, "-M", "-MF", "sketch.d", "sketch.cpp"], dir, deadline);
    if (deps.code === 0) {
      const dirs = [...(await allowedDirs(dir, deadline)), dir + path.sep];
      const outside = rulePaths(await readOwn(path.join(dir, "sketch.d"))).some((p) => {
        const full = path.resolve(dir, p);
        return !existsSync(full) || !dirs.some((d) => realpathSync(full).startsWith(d));
      });
      if (outside) return refuse(EMBED);
    } else {
      // The list is missing, so trust only messages about the sketch itself or a missing header.
      const own = parseDiagnostics(deps.out, dir).filter((d) => d.file === "sketch.ino").map((d) =>
        /No such file or directory/.test(d.message) ? { ...d, message: `${d.message}. That library is not available here. If it is your own file, put its code in this sketch.` } : d);
      return own.length ? { ok: false, diagnostics: own, log: "" } : refuse("The sketch's #include and # lines could not be processed.");
    }

    // 2. Compile to assembly, and check it before the assembler, which can read files too, sees it.
    const cc = await run("avr-g++", [...flags, "-S", ...incs, "sketch.cpp", "-o", "sketch.s"], dir, deadline);
    if (cc.code !== 0) return compilerFailed(cc.out);
    if (ASM_READS.test(await readOwn(path.join(dir, "sketch.s")))) return refuse(EMBED);
    const as = await run("avr-gcc", ["-c", `-mmcu=${MCU}`, "sketch.s", "-o", "sketch.o"], dir, deadline);
    if (as.code !== 0) return compilerFailed(as.out);

    const archives = [...libs.map((l) => path.join(ROOT, "build", `lib-${l}.a`)), path.join(ROOT, "build", "core.a")];
    // A group lets libraries that use each other resolve in any order. Without the "no" flags, a sketch
    // could fake a link-time-optimisation section and so start the compiler again with its own options.
    const ld = await run("avr-gcc", ["-w", "-Os", "-fno-lto", "-fno-use-linker-plugin", "-Wl,--gc-sections", `-mmcu=${MCU}`, "-o", "sketch.elf", "sketch.o", "-Wl,--start-group", ...archives, "-Wl,--end-group", "-lm"], dir, deadline);
    if (ld.code !== 0) {
      const undefinedRef = /undefined reference to `([^']+)'/.exec(ld.out);
      if (/region `(data|text)' overflowed|not within region `(data|text)'/.test(ld.out)) {
        const ram = /region `data'/.test(ld.out);
        return { ok: false, diagnostics: [{ file: "sketch.ino", line: 1, column: 1, severity: "error", message: ram ? `Not enough RAM: the Uno has ${RAM_MAX} bytes for variables and the stack. Shrink large arrays or keep text in flash with F("...").` : `Sketch is too big for the Uno's ${FLASH_MAX} bytes of flash.` }], log: ld.out.slice(0, 4000) };
      }
      return { ok: false, diagnostics: [{ file: "sketch.ino", line: 1, column: 1, severity: "error", message: undefinedRef ? `Undefined reference to ${undefinedRef[1]}. Is it declared but never defined?` : "Linking failed." }], log: ld.out.slice(0, 4000) };
    }

    const sz = await run("avr-size", ["-A", "sketch.elf"], dir, deadline);
    const { flash, ram } = sizes(sz.out);
    if (flash > FLASH_MAX) {
      return { ok: false, diagnostics: [{ file: "sketch.ino", line: 1, column: 1, severity: "error", message: `Sketch uses ${flash} bytes of flash; the Uno has ${FLASH_MAX}.` }], log: "" };
    }
    const hx = await run("avr-objcopy", ["-O", "ihex", "-R", ".eeprom", "sketch.elf", "sketch.hex"], dir, deadline);
    if (hx.code !== 0) return { ok: false, diagnostics: [{ file: "sketch.ino", line: 1, column: 1, severity: "error", message: "Could not produce a hex file." }], log: hx.out };
    const hex = await readOwn(path.join(dir, "sketch.hex"));
    const result = { ok: true, hex, flash, ram, flashMax: FLASH_MAX, ramMax: RAM_MAX, ms: Date.now() - t0 };
    if (cache.size >= 100) cache.delete(cache.keys().next().value);
    cache.set(key, result);
    return result;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
