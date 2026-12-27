/**
 * Reads a sketch the way the editor's highlighter does (a real C++ grammar that copes with
 * half-typed code) and answers questions about it: which functions and variables it has, and
 * what number a name stands for. Nothing is compiled or run.
 */
import { cppLanguage } from "@codemirror/lang-cpp";

type Tree = ReturnType<typeof cppLanguage.parser.parse>;
export type SyntaxNode = Tree["topNode"];

export interface FunctionInfo {
  name: string;
  /** As written, without the body: "void show(int digit)". */
  signature: string;
  params: string[];
  /** The comment just above it, if any. */
  comment: string;
  node: SyntaxNode;
  body: SyntaxNode | null;
}

export interface Variable {
  name: string;
  type: string;
  /** The declaration as written, on one line. */
  text: string;
  comment: string;
  /** The value it starts with. */
  init: SyntaxNode | null;
  /** What it was built with: `lcd(12, 11, 5)` has three. */
  args: SyntaxNode[];
  isArray: boolean;
  isParam: boolean;
  /** Something in the sketch gives it a new value. */
  changes: boolean;
  /** Where the name can be used. */
  from: number;
  to: number;
  nameFrom: number;
  /** The `for` it counts in, if it is that loop's counter and nothing else changes it. */
  loop: SyntaxNode | null;
}

/** Numbers the Arduino core gives names to, for an Uno. */
export const CORE_NUMBERS: Record<string, number> = {
  LED_BUILTIN: 13, A0: 14, A1: 15, A2: 16, A3: 17, A4: 18, A5: 19, SDA: 18, SCL: 19, SS: 10, MOSI: 11, MISO: 12, SCK: 13,
};

/** Replace code that `#if 0` switches off with spaces, so every position stays the same. */
function blankDisabled(code: string): string {
  if (!/^[ \t]*#[ \t]*if[ \t]+0\b/m.test(code)) return code;
  let depth = 0;
  return code
    .split("\n")
    .map((line) => {
      if (depth === 0) {
        if (/^\s*#\s*if\s+0\b/.test(line)) depth = 1;
        return line;
      }
      if (/^\s*#\s*if/.test(line)) depth++;
      else if (/^\s*#\s*endif/.test(line)) depth--;
      else if (depth === 1 && /^\s*#\s*el/.test(line)) depth = 0;
      return depth === 0 ? line : line.replace(/\S/g, " ");
    })
    .join("\n");
}

/** Children that matter: punctuation and comments are left out. */
export function kids(node: SyntaxNode): SyntaxNode[] {
  const out: SyntaxNode[] = [];
  for (let c = node.firstChild; c; c = c.nextSibling) if (/^[A-Z]/.test(c.name) && !/Comment$/.test(c.name)) out.push(c);
  return out;
}

const child = (node: SyntaxNode | null, name: string) => node?.getChild(name) ?? null;

/** Visit a node and everything inside it. */
export function walk(node: SyntaxNode, visit: (n: SyntaxNode) => void) {
  visit(node);
  for (let c = node.firstChild; c; c = c.nextSibling) walk(c, visit);
}

export class Sketch {
  readonly code: string;
  readonly tree: Tree;
  readonly functions: FunctionInfo[] = [];
  readonly variables: Variable[] = [];
  readonly defines = new Map<string, string>();
  /** Every #define, including the ones that take arguments, as written. */
  readonly defineText = new Map<string, string>();
  readonly includes: string[] = [];
  /** The code with comments and the insides of strings blanked out; positions are unchanged. */
  readonly plain: string;

  constructor(code: string) {
    this.code = blankDisabled(code);
    this.tree = cppLanguage.parser.parse(this.code);
    const chars = this.code.split("");
    const blank = (from: number, to: number) => {
      for (let i = from; i < to; i++) if (chars[i] !== "\n") chars[i] = " ";
    };
    walk(this.tree.topNode, (n) => {
      if (/Comment$/.test(n.name)) blank(n.from, n.to);
      else if (n.name === "String" || n.name === "RawString" || n.name === "CharLiteral") blank(n.from + 1, n.to - 1);
      else if (n.name === "PreprocDirective") this.directive(n);
      else if (n.name === "FunctionDefinition") this.addFunction(n);
      else if (n.name === "Declaration") this.addVariables(n);
      else if (n.name === "ParameterDeclaration") this.addParam(n);
    });
    this.plain = chars.join("");
    this.findChanges();
  }

  text(node: SyntaxNode): string {
    return this.code.slice(node.from, node.to);
  }

  private directive(n: SyntaxNode) {
    const line = this.text(n).trim();
    const inc = /^#\s*include\s*[<"]([^>"]+)[>"]/.exec(line);
    if (inc) this.includes.push(inc[1]);
    const def = /^#\s*define\s+(\w+)(\([^)]*\))?\s*([\s\S]*)$/.exec(line);
    if (!def) return;
    const value = def[3].replace(/\/\/.*$/m, "").replace(/\/\*[\s\S]*?\*\//g, "").trim();
    // Two different values depend on a condition we do not follow, so the name means nothing certain.
    if (!def[2]) this.defines.set(def[1], this.defines.has(def[1]) && this.defines.get(def[1]) !== value ? "" : value);
    this.defineText.set(def[1], line);
  }

  /** The comment on the lines just above, or at the end of the same line. */
  private commentFor(node: SyntaxNode): string {
    const clean = (s: string) => s.replace(/^\/\*+|\*+\/$/g, "").replace(/^\s*(\/\/+|\*)\s?/gm, "").replace(/\s+/g, " ").trim();
    const after = node.nextSibling;
    if (after && /Comment$/.test(after.name) && !this.code.slice(node.to, after.from).includes("\n")) return clean(this.text(after));
    let above = "";
    let top = node.from;
    for (let p = node.prevSibling; p && /Comment$/.test(p.name); p = p.prevSibling) {
      if (this.code.slice(p.to, top).split("\n").length > 2) break;
      // A comment at the end of the line before belongs to that line.
      const lineStart = this.code.lastIndexOf("\n", p.from - 1) + 1;
      if (this.code.slice(lineStart, p.from).trim()) break;
      above = `${clean(this.text(p))} ${above}`;
      top = p.from;
    }
    return above.trim();
  }

  private addFunction(n: SyntaxNode) {
    let decl: SyntaxNode | null = null;
    walk(n, (c) => {
      if (!decl && c.name === "FunctionDeclarator") decl = c;
    });
    const name = child(decl, "Identifier");
    if (!decl || !name) return;
    const body = child(n, "CompoundStatement");
    const params = child(decl, "ParameterList");
    this.functions.push({
      name: this.text(name),
      signature: this.code.slice(n.from, body?.from ?? n.to).replace(/\s+/g, " ").trim(),
      params: params ? kids(params).map((p) => this.text(p).replace(/\s+/g, " ")) : [],
      comment: this.commentFor(n),
      node: n,
      body,
    });
  }

  private scopeOf(n: SyntaxNode): SyntaxNode {
    let p = n.parent;
    while (p && !["CompoundStatement", "ForStatement", "ForRangeLoop", "FunctionDefinition", "LambdaExpression", "Program"].includes(p.name)) p = p.parent;
    return p ?? this.tree.topNode;
  }

  private add(decl: SyntaxNode, nameNode: SyntaxNode, type: string, more: Partial<Variable>) {
    const scope = this.scopeOf(decl);
    this.variables.push({
      name: this.text(nameNode), type, text: this.text(decl).replace(/\s+/g, " ").replace(/;$/, ""), comment: this.commentFor(decl),
      init: null, args: [], isArray: false, isParam: false, changes: false,
      from: decl.name === "ParameterDeclaration" ? scope.from : decl.from, to: scope.to, nameFrom: nameNode.from, loop: null, ...more,
    });
  }

  private addVariables(n: SyntaxNode) {
    const typeNode = kids(n).find((c) => /^(PrimitiveType|TypeIdentifier|SizedTypeSpecifier|ScopedTypeIdentifier|TemplateType)$/.test(c.name));
    if (!typeNode) return;
    const type = this.text(typeNode);
    const nameIn = (d: SyntaxNode): SyntaxNode | null => {
      if (d.name === "Identifier") return d;
      for (const k of ["Identifier", "ArrayDeclarator", "PointerDeclarator", "ReferenceDeclarator"]) {
        const c = child(d, k);
        if (c) return nameIn(c);
      }
      return null;
    };
    for (const d of kids(n)) {
      if (d.from < typeNode.to) continue;
      if (d.name === "Identifier") this.add(n, d, type, {});
      else if (d.name === "ArrayDeclarator") {
        const id = nameIn(d);
        if (id) this.add(n, id, type, { isArray: true });
      } else if (d.name === "FunctionDeclarator") {
        // `DHT dht(PIN, TYPE);` looks just like a function's declaration. For an object, it is not one.
        const id = child(d, "Identifier");
        const list = child(d, "ParameterList");
        if (id && list && typeNode.name === "TypeIdentifier" && kids(list).length && kids(list).every((p) => kids(p).length === 1)) {
          this.add(n, id, type, { args: kids(list).map((p) => kids(p)[0]) });
        }
      } else if (d.name === "InitDeclarator") {
        const id = nameIn(d);
        if (!id) continue;
        const args = child(d, "ArgumentList");
        const parts = kids(d);
        const last = parts[parts.length - 1];
        this.add(n, id, type, {
          isArray: !!child(d, "ArrayDeclarator"),
          args: args ? kids(args) : last.name === "InitializerList" && !child(d, "ArrayDeclarator") ? kids(last) : [],
          init: args || last.to === id.to ? null : last,
        });
      }
    }
  }

  private addParam(n: SyntaxNode) {
    let p: SyntaxNode | null = n;
    while (p && p.name !== "FunctionDefinition" && p.name !== "LambdaExpression") p = p.parent;
    if (!p) return;
    const parts = kids(n);
    let id: SyntaxNode | null = null;
    walk(n, (c) => {
      if (!id && c.name === "Identifier") id = c;
    });
    if (id && parts.length > 1) this.add(n, id, this.text(parts[0]), { isParam: true, changes: true });
  }

  private findChanges() {
    walk(this.tree.topNode, (n) => {
      let target: SyntaxNode | null = null;
      if (n.name === "AssignmentExpression") target = kids(n)[0];
      else if (n.name === "UpdateExpression") target = kids(n).find((c) => c.name !== "UpdateOp") ?? null;
      else if (n.name === "PointerExpression" && this.text(n).startsWith("&")) target = kids(n).at(-1) ?? null;
      while (target && (target.name === "SubscriptExpression" || target.name === "ParenthesizedExpression")) target = kids(target)[0] ?? null;
      if (target?.name !== "Identifier") return;
      const v = this.lookup(this.text(target), target.from);
      if (!v) return;
      const loop = n.parent?.name === "ForStatement" ? n.parent : null;
      if (loop && !v.changes && v.nameFrom > loop.from && v.nameFrom < loop.to) v.loop = loop;
      else v.loop = null;
      v.changes = true;
    });
  }

  /** The variable a name means at a position: the innermost one in reach. */
  lookup(name: string, at: number): Variable | null {
    let best: Variable | null = null;
    for (const v of this.variables) {
      if (v.name === name && v.from <= at && v.to >= at && (!best || v.to - v.from <= best.to - best.from)) best = v;
    }
    return best;
  }

  /** What an expression works out to, if that is certain. `int` is true for numbers the Uno keeps in 16 bits. */
  value(node: SyntaxNode | null, depth = 0): { n: number; int: boolean } | null {
    if (!node || depth > 12) return null;
    switch (node.name) {
      case "Number":
        return numberOf(this.text(node));
      case "ParenthesizedExpression":
        return this.value(kids(node)[0] ?? null, depth + 1);
      case "Identifier":
      case "TypeIdentifier": {
        const name = this.text(node);
        const v = this.lookup(name, node.from);
        if (v) {
          if (v.changes || v.isArray || v.isParam || !v.init) return null;
          const got = this.value(v.init, depth + 1);
          return got && { n: got.n, int: got.int && /^(int|byte|uint8_t|int8_t|int16_t|char|short)$/.test(v.type) };
        }
        return this.defineValue(name, 0) ?? numberOf(name); // B101 is a name to the grammar
      }
      case "UnaryExpression": {
        const inner = this.value(kids(node).at(-1) ?? null, depth + 1);
        return inner && this.text(node).startsWith("-") ? { n: -inner.n, int: inner.int } : null;
      }
      case "BinaryExpression": {
        const [a, op, b] = kids(node);
        const x = this.value(a, depth + 1), y = this.value(b, depth + 1);
        if (!x || !y || !op) return null;
        const int = x.int && y.int;
        const whole = Number.isInteger(x.n) && Number.isInteger(y.n);
        let n: number;
        switch (this.text(op)) {
          case "+": n = x.n + y.n; break;
          case "-": n = x.n - y.n; break;
          case "*": n = x.n * y.n; break;
          case "/": if (!whole || !y.n) return null; n = Math.trunc(x.n / y.n); break;
          case "%": if (!whole || !y.n) return null; n = x.n % y.n; break;
          default: return null;
        }
        // Too big for the type: the real result is something else.
        return int && Math.abs(n) > 32767 ? null : { n, int };
      }
    }
    return null;
  }

  private defineValue(name: string, depth: number): { n: number; int: boolean } | null {
    if (depth > 8) return null;
    if (this.defines.has(name)) {
      const raw = this.defines.get(name)!.replace(/^\(\s*(.*?)\s*\)$/, "$1");
      return /^\w+$/.test(raw) ? numberOf(raw) ?? this.defineValue(raw, depth + 1) : null;
    }
    return Object.hasOwn(CORE_NUMBERS, name) ? { n: CORE_NUMBERS[name], int: true } : null;
  }

  /** Every value an expression can have: one number, a whole array's, or a counting loop's. Null if unknown. */
  values(node: SyntaxNode | null): number[] | null {
    if (!node) return null;
    const one = this.value(node);
    if (one) return [one.n];
    if (node.name === "ParenthesizedExpression") return this.values(kids(node)[0] ?? null);
    if (node.name === "SubscriptExpression") return this.arrayValues(kids(node)[0] ?? null);
    if (node.name === "Identifier") {
      const v = this.lookup(this.text(node), node.from);
      if (v?.loop && !v.isParam) return this.loopValues(v);
    }
    return null;
  }

  /** The numbers in an array that never changes. */
  arrayValues(node: SyntaxNode | null): number[] | null {
    if (!node || (node.name !== "Identifier" && node.name !== "TypeIdentifier")) return null;
    const v = this.lookup(this.text(node), node.from);
    if (!v?.isArray || v.changes || v.init?.name !== "InitializerList") return null;
    const out: number[] = [];
    for (const k of kids(v.init)) {
      const n = this.value(k);
      if (!n) return null;
      out.push(n.n);
    }
    return out;
  }

  /** What a loop like `for (int pin = 2; pin <= 8; pin++)` counts through. */
  private loopValues(v: Variable): number[] | null {
    const parts = kids(v.loop!);
    const test = parts.find((p) => p.name === "BinaryExpression");
    const step = parts.find((p) => p.name === "UpdateExpression");
    const start = this.value(v.init);
    if (!test || !step || !start || !this.text(step).includes("++")) return null;
    const [left, op, right] = kids(test);
    const end = this.value(right);
    if (!end || this.text(left) !== v.name) return null;
    const last = this.text(op) === "<" ? end.n - 1 : this.text(op) === "<=" ? end.n : NaN;
    if (!(last - start.n < 64)) return null;
    return Array.from({ length: Math.max(0, last - start.n + 1) }, (_, i) => start.n + i);
  }
}

/** A number as C++ writes it: 13, 0x3C, 0b101, B101, 1000UL, 5.0. */
export function numberOf(text: string): { n: number; int: boolean } | null {
  const bin = /^(?:0b|B)([01]+)$/.exec(text);
  if (bin) return { n: parseInt(bin[1], 2), int: true };
  const m = /^(0x[\da-f]+|\d+)([ul]*)$/i.exec(text);
  if (m) {
    const n = /^0\d/.test(m[1]) ? parseInt(m[1], 8) : Number(m[1]);
    return { n, int: !m[2] && n <= 32767 };
  }
  return /^(\d+\.\d*|\.\d+)f?$/i.test(text) ? { n: parseFloat(text), int: false } : null;
}
