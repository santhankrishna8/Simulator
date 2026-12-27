/**
 * Sketch check: finds mistakes beginners often make, without compiling. A wrong hint teaches a
 * wrong lesson, so every rule stays quiet when it cannot be sure: a pin number it cannot work
 * out, a library it does not know, or a chip register used directly all make it say less.
 */
import { CATALOG } from "@/sim/catalog";
import type { Doc } from "@/sim/model";
import { UNO_PIN_IDS } from "@/sim/pins";
import { buildNets } from "@/lessons/nets";
import { kids, Sketch, walk, type SyntaxNode } from "./parse";

export type HintRule =
  | "assign-in-if" | "compare-statement" | "stray-semicolon" | "no-pinmode" | "no-pwm" | "no-serial-begin"
  | "delay-in-interrupt" | "interrupt-pin" | "slow-loop" | "serial-pins" | "overflow" | "unwired-pin" | "unused-wire";

export interface Hint {
  rule: HintRule;
  /** Where in the sketch; a hint about the bench alone has no place. */
  from?: number;
  to?: number;
  /** Counted from 1. */
  line?: number;
  message: string;
}

interface Call {
  name: string;
  /** For `lcd.print()`, "lcd". */
  object: string | null;
  args: SyntaxNode[];
  node: SyntaxNode;
}

const PWM = [3, 5, 6, 9, 10, 11];
/** Functions whose first argument is a pin. */
const PIN_CALLS = new Set(["pinMode", "digitalWrite", "digitalRead", "analogRead", "analogWrite", "tone", "noTone", "pulseIn", "pulseInLong", "shiftOut", "shiftIn", "digitalPinToInterrupt"]);
const KNOWN_HEADERS = new Set([
  "Arduino.h", "Servo.h", "Stepper.h", "LiquidCrystal.h", "Wire.h", "SPI.h", "EEPROM.h", "SoftwareSerial.h", "DHT.h", "DHT_U.h", "Adafruit_Sensor.h", "Adafruit_GFX.h", "Adafruit_SSD1306.h",
  "Adafruit_NeoPixel.h", "Keypad.h", "RTClib.h", "math.h", "stdint.h", "string.h", "stdlib.h", "avr/pgmspace.h", "avr/interrupt.h", "avr/wdt.h", "avr/sleep.h",
]);

export const pinName = (pin: number) => (pin >= 14 ? `A${pin - 14}` : `${pin}`);
const list = (items: string[]) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);

/** Look a sketch over, and compare it with the bench if there is one. */
export function checkSketch(code: string, doc: Doc | null = null): Hint[] {
  const sk = new Sketch(code);
  const hints: Hint[] = [];
  const lineAt = (pos: number) => code.slice(0, pos).split("\n").length;
  const add = (rule: HintRule, node: { from: number; to: number } | null, message: string) =>
    hints.push(node ? { rule, from: node.from, to: node.to, line: lineAt(node.from), message } : { rule, message });

  const calls = callsIn(sk, sk.tree.topNode);
  statements(sk, add);

  /* ----- serial ----- */
  const serialUse = calls.find((c) => c.object === "Serial" && /^(print|println|write|read|available|parseInt|parseFloat|readString|readStringUntil|readBytes)$/.test(c.name));
  const begins = /\bSerial\s*\.\s*begin\b/.test(sk.plain);
  if (serialUse && !begins) {
    add("no-serial-begin", serialUse.node, `Serial.${serialUse.name}() does nothing until the serial port is started. Add Serial.begin(9600); to setup().`);
  }

  /* ----- interrupts ----- */
  interrupts(sk, calls, add);

  /* ----- a loop that sleeps ----- */
  slowLoop(sk, add);

  /* ----- pins ----- */
  const pins = pinUse(sk, calls);
  if (!pins.registers) pinRules(sk, calls, pins, begins, add);
  if (doc && !pins.registers) benchRules(doc, pins, !!serialUse || begins, add);

  return hints.sort((a, b) => (a.from ?? Infinity) - (b.from ?? Infinity));
}

type Add = (rule: HintRule, node: { from: number; to: number } | null, message: string) => void;

function callsIn(sk: Sketch, root: SyntaxNode): Call[] {
  const out: Call[] = [];
  walk(root, (n) => {
    if (n.name !== "CallExpression") return;
    const [fn, args] = kids(n);
    if (!fn || args?.name !== "ArgumentList") return;
    const field = fn.name === "FieldExpression" ? kids(fn) : null;
    if (fn.name !== "Identifier" && !field) return;
    out.push({ name: sk.text(field ? field[1] ?? fn : fn), object: field ? sk.text(field[0]) : null, args: kids(args), node: n });
  });
  return out;
}

/** The next statement, past any comments. */
function following(n: SyntaxNode): SyntaxNode | null {
  let s = n.nextSibling;
  while (s && /Comment$/.test(s.name)) s = s.nextSibling;
  return s && /^[A-Z]/.test(s.name) ? s : null;
}

function statements(sk: Sketch, add: Add) {
  const indent = (pos: number) => {
    const start = sk.code.lastIndexOf("\n", pos - 1) + 1;
    return /^[ \t]*/.exec(sk.code.slice(start, pos))![0].length;
  };
  const isEmpty = (n: SyntaxNode | undefined) => n?.name === "ExpressionStatement" && sk.text(n).trim() === ";";
  /** The lone `;` is followed by what was clearly meant to be the body. */
  const cutsOff = (n: SyntaxNode) => {
    const next = following(n);
    if (!next) return false;
    if (next.name === "CompoundStatement") return true;
    return sk.code.slice(n.to, next.from).includes("\n") && indent(next.from) > indent(n.from) && isFirstOnLine(sk, next.from) && isFirstOnLine(sk, n.from);
  };

  walk(sk.tree.topNode, (n) => {
    if (n.name === "IfStatement" || n.name === "WhileStatement") {
      const word = n.name === "IfStatement" ? "if" : "while";
      const cond = n.getChild("ConditionClause");
      if (cond) findAssign(sk, cond, word, add);
      const parts = kids(n);
      const body = parts[parts.findIndex((p) => p.name === "ConditionClause") + 1];
      if (!isEmpty(body)) return;
      if (word === "if" ? !n.getChild("else") : cutsOff(n)) {
        add("stray-semicolon", body!, word === "if"
          ? "This semicolon ends the if, so what follows always runs. Remove the semicolon after the closing bracket."
          : "This semicolon ends the while, so it waits here forever and never runs what follows. Remove the semicolon.");
      }
    } else if (n.name === "ForStatement") {
      const body = kids(n).at(-1);
      if (isEmpty(body) && n.lastChild!.from === body!.from && cutsOff(n)) {
        add("stray-semicolon", body!, "This semicolon ends the for loop, so the loop does nothing and what follows runs only once. Remove the semicolon.");
      }
    } else if (n.name === "ExpressionStatement") {
      const e = kids(n)[0];
      if (e?.name !== "BinaryExpression") return;
      const [left, op, right] = kids(e);
      if (right && sk.text(op) === "==" && /^(Identifier|SubscriptExpression)$/.test(left.name)) {
        add("compare-statement", e, `This compares ${sk.text(left)} with ${sk.text(right)} and forgets the answer. To change ${sk.text(left)}, use a single =.`);
      }
    } else if (n.name === "BinaryExpression") {
      const [a, op, b] = kids(n);
      if (!b || sk.text(op) !== "*") return;
      // The grammar takes `(long)60 * 1000` as a cast of the whole sum, though the cast belongs to the 60.
      let outer = n.parent;
      while (outer?.name === "BinaryExpression") outer = outer.parent;
      if (outer?.name === "CastExpression") return;
      const x = sk.value(a), y = sk.value(b);
      if (x?.int && y?.int && Math.abs(x.n * y.n) > 32767) {
        const first = a.name === "Number" ? sk.text(a) : null;
        add("overflow", n, `This makes ${(x.n * y.n).toLocaleString("en")}, but an int on the Uno only holds up to 32,767. ${first ? `Write ${first}UL instead of ${first}` : "Put UL after one of the numbers"} to use a bigger type.`);
      }
    }
  });
}

const isFirstOnLine = (sk: Sketch, pos: number) => !sk.code.slice(sk.code.lastIndexOf("\n", pos - 1) + 1, pos).trim();

/**
 * `=` where `==` was meant. Storing what a function returns and testing it in one go is a
 * normal thing to write, and so is an assignment in its own brackets, so those are left alone.
 */
function findAssign(sk: Sketch, node: SyntaxNode, word: string, add: Add) {
  const report = (at: SyntaxNode, left: string, right: string) =>
    add("assign-in-if", at, `A single = stores ${right} in ${left}. To ask whether they are equal, use ==, as in ${word} (${left} == ${right}).`);
  for (const c of kids(node)) {
    if (c.name === "AssignmentExpression") {
      const [left, right] = kids(c);
      if (!right || c.getChild("UpdateOp")) continue;
      let hasCall = false;
      walk(right, (x) => {
        if (x.name === "CallExpression") hasCall = true;
      });
      if (left.name === "CallExpression" || !hasCall) report(c, sk.text(left), sk.text(right));
    } else if (c.name === "BinaryExpression" || c.name === "UnaryExpression") findAssign(sk, c, word, add);
    else if (c.name === "Declaration") {
      // `a && b = 1` reads as a declaration to the grammar, but nobody declares that inside an if.
      const m = /^\w+\s*&&\s*(\w+)\s*=\s*([\w.]+)$/.exec(sk.text(c));
      if (m) report(c, m[1], m[2]);
    }
  }
}

function interrupts(sk: Sketch, calls: Call[], add: Add) {
  const start: { name: string; body: SyntaxNode }[] = [];
  const bodyOf = (name: string) => sk.functions.find((f) => f.name === name)?.body ?? null;
  for (const c of calls) {
    if (c.object || c.name !== "attachInterrupt") continue;
    const [pin, fn] = c.args;
    if (fn?.name === "Identifier" && bodyOf(sk.text(fn))) start.push({ name: `${sk.text(fn)}()`, body: bodyOf(sk.text(fn))! });
    else if (fn?.name === "LambdaExpression") start.push({ name: "this function", body: fn });
    const inner = pin?.name === "CallExpression" && sk.text(kids(pin)[0]) === "digitalPinToInterrupt" ? kids(kids(pin)[1])[0] : null;
    const n = sk.value(inner ?? pin ?? null)?.n;
    if (n === undefined) continue;
    if (inner && n !== 2 && n !== 3) add("interrupt-pin", inner, `Pin ${pinName(n)} cannot start an interrupt this way. On the Uno only pins 2 and 3 can.`);
    else if (!inner && n > 1) {
      add("interrupt-pin", pin, n < 4
        ? `attachInterrupt() wants an interrupt number here, not a pin. Write digitalPinToInterrupt(${n}).`
        : "On the Uno only pins 2 and 3 can do this. Write digitalPinToInterrupt(2) or digitalPinToInterrupt(3).");
    }
  }
  for (const f of sk.functions) if (f.name === "ISR" && f.body) start.push({ name: "an interrupt", body: f.body });

  const done = new Set<number>();
  for (const { name, body } of start) {
    const queue = [body];
    const visited = new Set<number>();
    while (queue.length) {
      const b = queue.pop()!;
      if (visited.has(b.from)) continue;
      visited.add(b.from);
      for (const c of callsIn(sk, b)) {
        if (c.object) continue;
        if (c.name === "delay" && !done.has(c.node.from)) {
          done.add(c.node.from);
          add("delay-in-interrupt", c.node, `delay() does not work here, because ${name} runs as an interrupt and the clock behind delay() stops meanwhile. Set a variable in the interrupt and do the waiting in loop().`);
        }
        const next = bodyOf(c.name);
        if (next) queue.push(next);
      }
    }
  }
}

/** Seconds of delay() on every pass of a loop() that also reads a button. */
function slowLoop(sk: Sketch, add: Add) {
  const loop = sk.functions.find((f) => f.name === "loop")?.body;
  if (!loop) return;
  let total = 0;
  let first: SyntaxNode | null = null;
  for (const s of kids(loop)) {
    // Only what runs on every pass. A delay inside an if is usually there on purpose.
    const e = s.name === "ExpressionStatement" ? kids(s)[0] : null;
    if (e?.name !== "CallExpression" || sk.text(kids(e)[0]) !== "delay") continue;
    total += sk.value(kids(kids(e)[1])[0] ?? null)?.n ?? 0;
    first ??= e;
  }
  const reads = callsIn(sk, loop).some((c) => (!c.object && c.name === "digitalRead") || (c.object && c.name === "getKey"));
  if (first && total >= 1000 && reads) {
    add("slow-loop", first, `loop() spends ${total / 1000} s in delay() each time round, and cannot read its pins meanwhile, so a quick press is missed. Shorter delays help, or use millis() to time things without stopping.`);
  }
}

/* ---------- pins ---------- */

interface PinUse {
  /** Each pin the sketch uses, and where first. */
  used: Map<number, SyntaxNode>;
  /** Some pin could not be worked out, so "never used" cannot be claimed. */
  unsure: boolean;
  /** The sketch talks to the chip's registers itself, so nothing can be claimed about pins. */
  registers: boolean;
  /** Pins a library looks after, which need no pinMode(). */
  library: Set<number>;
  /** Pins that may well be left open on purpose. */
  open: Set<number>;
}

function pinUse(sk: Sketch, calls: Call[]): PinUse {
  const out: PinUse = {
    used: new Map(), unsure: false, library: new Set(), open: new Set(),
    registers: /\b(PORT[BCD]|DDR[BCD]|PIN[BCD]|asm|__asm__)\b/.test(sk.plain) || [...sk.defineText.values()].some((d) => /digitalWrite|digitalRead|pinMode/.test(d)),
  };
  const claim = (values: number[] | null, at: SyntaxNode, library = false) => {
    if (!values) {
      out.unsure = true;
      return;
    }
    for (const v of values) {
      if (v < 0 || v > 19) continue; // -1 is how libraries spell "not connected"
      if (!out.used.has(v)) out.used.set(v, at);
      if (library) out.library.add(v);
    }
  };
  const array = (node: SyntaxNode | undefined) => (node ? claim(sk.arrayValues(node), node, true) : void (out.unsure = true));

  if (sk.includes.some((h) => !KNOWN_HEADERS.has(h))) out.unsure = true;
  const wired = (from: number, to: number, header: string) => {
    if (!sk.includes.includes(header)) return;
    for (let p = from; p <= to; p++) out.library.add(p);
  };
  wired(10, 13, "SPI.h");
  if (calls.some((c) => c.object === "Wire") || sk.includes.some((h) => /SSD1306|RTClib/.test(h))) wired(18, 19, sk.includes.find((h) => /Wire|SSD1306|RTClib/.test(h)) ?? "");

  const random = calls.some((c) => c.name === "randomSeed");
  for (const c of calls) {
    if (!c.object && PIN_CALLS.has(c.name) && c.args.length) {
      // analogRead(0) means A0.
      const values = sk.values(c.args[0]);
      claim(c.name === "analogRead" ? values?.map((v) => (v < 6 ? v + 14 : v)) ?? null : values, c.args[0]);
      if (c.name.startsWith("shift") && c.args[1]) claim(sk.values(c.args[1]), c.args[1]);
      // Noise from an open pin is the usual way to seed random numbers.
      if (random && c.name === "analogRead") for (const v of values ?? []) out.open.add(v < 6 ? v + 14 : v);
    } else if (c.object && c.name === "attach" && c.args.length) claim(sk.values(c.args[0]), c.args[0], true);
    else if (!c.object && c.name === "Keypad") {
      array(c.args[1]);
      array(c.args[2]);
    }
  }

  for (const v of sk.variables) {
    const pick = (...at: number[]) => at.forEach((i) => v.args[i] && claim(sk.values(v.args[i]), v.args[i], true));
    switch (v.type) {
      case "LiquidCrystal": pick(...v.args.keys()); break;
      case "Stepper": pick(...[...v.args.keys()].slice(1)); break;
      case "DHT": pick(0); break;
      case "Adafruit_NeoPixel": pick(1); break;
      case "SoftwareSerial": pick(0, 1); break;
      case "Adafruit_SSD1306": pick(3); break;
      case "Keypad":
        if (v.args.length) {
          array(v.args[1]);
          array(v.args[2]);
        }
        break;
      default:
    }
  }
  return out;
}

function pinRules(sk: Sketch, calls: Call[], pins: PinUse, begins: boolean, add: Add) {
  const on = (...names: string[]) => calls.filter((c) => !c.object && names.includes(c.name) && c.args.length);

  /* An output nobody set up. analogWrite() and tone() set the pin up themselves. */
  const setUp = new Set<number>(pins.library);
  let unsure = false;
  for (const c of on("pinMode", "analogWrite", "tone")) {
    const values = sk.values(c.args[0]);
    if (values) values.forEach((v) => setUp.add(v));
    else unsure = true;
  }
  const told = new Set<number>();
  if (!unsure) {
    for (const c of on("digitalWrite", "shiftOut")) {
      for (const arg of c.name === "shiftOut" ? c.args.slice(0, 2) : c.args.slice(0, 1)) {
        const missing = (sk.values(arg) ?? []).filter((v) => v >= 0 && v < 20 && !setUp.has(v) && !told.has(v));
        if (!missing.length) continue;
        missing.forEach((v) => told.add(v));
        const what = missing.length === 1 ? `Pin ${pinName(missing[0])} is` : `Pins ${list(missing.map(pinName))} are`;
        add("no-pinmode", c.node, `${what} not set up as an output, so an LED there would barely glow. Add pinMode(${sk.text(arg)}, OUTPUT); to setup().`);
      }
    }
  }

  /* Dimming a pin that cannot. */
  const servo = sk.variables.some((v) => v.type === "Servo");
  const toneUsed = on("tone").length > 0;
  const dimmed = new Set<number>();
  for (const c of on("analogWrite")) {
    for (const v of sk.values(c.args[0]) ?? []) {
      if (v < 0 || dimmed.has(v)) continue;
      dimmed.add(v);
      if (!PWM.includes(v)) add("no-pwm", c.node, `Pin ${pinName(v)} cannot do analogWrite(): it can only be fully on or fully off. Use a pin marked ~, which are 3, 5, 6, 9, 10 and 11.`);
      else if (servo && (v === 9 || v === 10)) add("no-pwm", c.node, `The Servo library takes over the timer behind pins 9 and 10, so analogWrite() does not work on pin ${v} here. Use pin 3, 5, 6 or 11.`);
      else if (toneUsed && (v === 3 || v === 11)) add("no-pwm", c.node, `tone() uses the timer behind pins 3 and 11, so analogWrite() on pin ${v} is disturbed while a tone plays. Use pin 5, 6, 9 or 10.`);
    }
  }

  /* Pins 0 and 1 belong to the serial port. */
  if (begins) {
    const c = on("pinMode", "digitalWrite", "analogWrite").find((x) => (sk.values(x.args[0]) ?? []).some((v) => v === 0 || v === 1));
    if (c) add("serial-pins", c.node, "Pins 0 and 1 carry the serial messages to your computer, so using them for something else garbles both. Move the wire to another pin.");
  }
}

function benchRules(doc: Doc, pins: PinUse, serial: boolean, add: Add) {
  const uno = doc.parts.find((p) => p.type === "uno");
  // On a bare board the circuit is still to come, so there is nothing to compare yet.
  if (!uno || !pins.used.size || !doc.parts.some((p) => p.type !== "uno" && p.type !== "breadboard")) return;
  const groups = buildNets(doc).groups();
  const others = (pin: number) => {
    const id = UNO_PIN_IDS[pin];
    const g = groups.find((x) => x.pins.some((p) => p.partId === uno.id && p.pin === id));
    return (g?.pins ?? []).filter((p) => p.partId !== uno.id || p.pin !== id);
  };

  for (const [pin, at] of pins.used) {
    if (pin === 13 || pins.open.has(pin) || (serial && pin < 2)) continue; // 13 has the L light on the board itself
    if (!others(pin).length) add("unwired-pin", at, `The sketch uses pin ${pinName(pin)}, but nothing on the bench is wired to it.`);
  }

  if (pins.unsure) return;
  UNO_PIN_IDS.forEach((_, pin) => {
    if (pins.used.has(pin) || pins.library.has(pin) || (serial && pin < 2)) return;
    const on = others(pin);
    if (on.some((p) => p.partId === uno.id)) return; // tied to 5V, ground or another pin
    const part = on.map((p) => doc.parts.find((x) => x.id === p.partId)!).find((p) => p.type !== "scope" && p.type !== "meter");
    if (!part) return;
    const name = CATALOG[part.type].name;
    add("unused-wire", null, `Pin ${pinName(pin)} is wired to a part (${name}), but the sketch never uses that pin.`);
  });
}
