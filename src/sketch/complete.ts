/** Suggestions while typing, and help over a word, for the sketch editor. */
import { snippet, type Completion, type CompletionContext, type CompletionResult } from "@codemirror/autocomplete";
import { syntaxTree } from "@codemirror/language";
import type { EditorState, Text } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import {
  CONSTANTS, FUNCTIONS, HEADERS, insertText, KEYWORDS, LIBRARIES, docFor, memberDoc, SNIPPETS, toSnippet, TYPES, type Doc,
} from "./docs";
import { Sketch } from "./parse";

export interface Help {
  sig: string;
  info: string;
  params?: Record<string, string>;
  /** A closing remark, such as where something is defined. */
  note?: string;
}

const cache = new WeakMap<Text, Sketch>();
function sketchOf(state: EditorState): Sketch {
  let sk = cache.get(state.doc);
  if (!sk) cache.set(state.doc, (sk = new Sketch(state.doc.toString())));
  return sk;
}

const lineOf = (sk: Sketch, pos: number) => sk.code.slice(0, pos).split("\n").length;

/** What an object is: `lcd` is a LiquidCrystal, `Serial` is Serial. */
function typeOfName(sk: Sketch, name: string, at: number): string | null {
  const v = sk.lookup(name, at);
  if (v) return v.type;
  return Object.hasOwn(LIBRARIES, name) && LIBRARIES[name].ready ? name : null;
}

/** Help for one of the sketch's own names. */
function ownHelp(sk: Sketch, name: string, at: number): Help | null {
  const v = sk.lookup(name, at);
  if (v) {
    const kind = v.isParam ? "A parameter of this function." : v.text.startsWith("const ") ? "A fixed value in your sketch." : "A variable in your sketch.";
    return { sig: v.text, info: v.comment || kind, note: `Line ${lineOf(sk, v.nameFrom)}` };
  }
  const f = sk.functions.find((x) => x.name === name);
  // setup() and loop() are explained as part of the language.
  if (f && name !== "setup" && name !== "loop") return { sig: f.signature, info: f.comment || "A function in your sketch.", note: `Line ${lineOf(sk, f.node.from)}` };
  const def = sk.defineText.get(name);
  return def ? { sig: def, info: "A name your sketch gives to a value." } : null;
}

const quiet = (name: string) => /Comment$|String|CharLiteral/.test(name);

/** Help for the word at a position, or null if there is nothing to say. */
export function helpAt(state: EditorState, pos: number): { from: number; to: number; help: Help } | null {
  const line = state.doc.lineAt(pos);
  if (quiet(syntaxTree(state).resolveInner(pos, 1).name)) return null;
  let from = pos - line.from, to = from;
  while (from > 0 && /\w/.test(line.text[from - 1])) from--;
  while (to < line.text.length && /\w/.test(line.text[to])) to++;
  if (from === to) return null;
  if (line.text[from - 1] === "#") from--;
  const word = line.text.slice(from, to);
  const at = line.from + from;
  const sk = sketchOf(state);
  const owner = /(\w+)\s*\.\s*$/.exec(line.text.slice(0, from));
  let help: Help | null;
  if (owner) {
    const kind = typeOfName(sk, owner[1], at);
    help = kind ? memberDoc(kind, word) : null;
  } else if (/\.\s*$/.test(line.text.slice(0, from))) help = null;
  else help = ownHelp(sk, word, at) ?? docFor(word);
  return help && { from: at, to: line.from + to, help };
}

/** The help as something to show on the page. */
export function renderHelp(help: Help): HTMLElement {
  const box = document.createElement("div");
  box.className = "code-help";
  const el = (tag: string, text: string, into: HTMLElement = box) => {
    const e = document.createElement(tag);
    e.textContent = text;
    into.appendChild(e);
    return e;
  };
  el("code", help.sig);
  el("p", help.info);
  if (help.params) {
    const dl = el("dl", "");
    for (const [name, what] of Object.entries(help.params)) {
      el("dt", name, dl);
      el("dd", what, dl);
    }
  }
  if (help.note) el("small", help.note);
  return box;
}

/** Add the library's #include below the ones already there, if it is missing. */
function includeChange(sk: Sketch, header: string | null): { from: number; insert: string } | null {
  if (!header || sk.includes.includes(header)) return null;
  let last = -1;
  for (const m of sk.code.matchAll(/^[ \t]*#include.*$/gm)) last = m.index + m[0].length;
  if (last >= 0) return { from: last, insert: `\n#include <${header}>` };
  // Below the comment that opens the sketch.
  const intro = /^(?:[ \t]*\/\/.*\n)*/.exec(sk.code)![0];
  return { from: intro.length, insert: `${intro ? "\n" : ""}#include <${header}>\n${sk.code.slice(intro.length).startsWith("\n") ? "" : "\n"}` };
}

function completion(d: Doc, header: string | null = null, boost = 0): Completion {
  const template = insertText(d);
  const run = snippet(toSnippet(template));
  return {
    label: d.name,
    type: d.kind,
    detail: d.kind === "function" ? d.sig.slice(d.name.length) : undefined,
    boost,
    info: () => renderHelp(d),
    apply: (view: EditorView, c: Completion, from: number, to: number) => {
      const add = includeChange(sketchOf(view.state), header);
      if (add && add.from <= from) {
        view.dispatch({ changes: add });
        from += add.insert.length;
        to += add.insert.length;
      }
      // The brackets are already there: only the name is wanted.
      if (d.kind === "function" && view.state.sliceDoc(to, to + 1) === "(") view.dispatch({ changes: { from, to, insert: d.name }, selection: { anchor: from + d.name.length } });
      else run(view, c, from, to);
    },
  };
}

const LANGUAGE: Completion[] = [
  ...FUNCTIONS.map((d) => completion(d)), ...CONSTANTS.map((d) => completion(d)), ...TYPES.map((d) => completion(d)), ...KEYWORDS.map((d) => completion(d)),
  ...SNIPPETS.map((d) => completion(d, null, 1)),
];
const MEMBERS = new Map<string, Completion[]>();
const membersOf = (type: string) => {
  let list = MEMBERS.get(type);
  if (!list) MEMBERS.set(type, (list = LIBRARIES[type].members.map((d) => completion(d))));
  return list;
};

/** Suggestions for what is being typed. */
export function complete(ctx: CompletionContext): CompletionResult | null {
  const { state, pos } = ctx;
  const line = state.doc.lineAt(pos);
  const before = line.text.slice(0, pos - line.from);

  const inc = /^\s*#\s*include\s*<?([\w./]*)$/.exec(before);
  if (inc && /[<\w]$/.test(before) && before.includes("<")) {
    const from = pos - inc[1].length;
    const closed = state.sliceDoc(pos, pos + 1) === ">";
    return {
      from, validFor: /^[\w./]*$/,
      options: Object.entries(HEADERS).map(([h, info]) => ({ label: h, type: "constant", apply: closed ? h : `${h}>`, info })),
    };
  }
  if (quiet(syntaxTree(state).resolveInner(pos, -1).name)) return null;

  const sk = sketchOf(state);
  const member = /(\w+)\s*\.\s*(\w*)$/.exec(before);
  if (member && !/^\d/.test(member[1])) {
    const type = typeOfName(sk, member[1], pos);
    if (!type || !Object.hasOwn(LIBRARIES, type)) return null;
    return { from: pos - member[2].length, options: membersOf(type), validFor: /^\w*$/ };
  }

  const word = /#?\w*$/.exec(before)![0];
  if (/^\d/.test(word) || /[.]\s*\w*$/.test(before) || (!word && !ctx.explicit)) return null;

  const from = pos - word.length;
  const own: Completion[] = [];
  const seen = new Set<string>();
  for (const v of sk.variables) {
    // The name being typed right now is not a suggestion for itself.
    if (seen.has(v.name) || v.nameFrom === from || sk.lookup(v.name, pos) !== v) continue;
    seen.add(v.name);
    own.push({ label: v.name, type: "variable", detail: v.type, boost: 20, info: () => renderHelp(ownHelp(sk, v.name, pos)!) });
  }
  for (const f of sk.functions) {
    if (seen.has(f.name) || f.name === "setup" || f.name === "loop" || f.name === "ISR" || f.node.from === from) continue;
    seen.add(f.name);
    const help = ownHelp(sk, f.name, pos);
    if (!help) continue;
    // `int digit` is offered as `digit`.
    const names = f.params.map((p) => /(\w+)(?:\[\w*\])?$/.exec(p)?.[1] ?? "value");
    own.push({ ...completion({ name: f.name, kind: "function", sig: `${f.name}(${f.params.join(", ")})`, info: help.info, insert: `${f.name}(${names.map((p) => `\${${p}}`).join(", ")})` }, null, 15), info: () => renderHelp(help) });
  }
  for (const name of sk.defines.keys()) if (!seen.has(name)) own.push({ label: name, type: "constant", detail: sk.defines.get(name) || undefined, boost: 20 });

  // Looked for in the text, as a half-typed function is not one to the grammar yet.
  const has = (name: string) => new RegExp(`\\bvoid\\s+${name}\\s*\\(`).test(sk.plain);
  const libraries = Object.values(LIBRARIES)
    .filter((l) => l.doc.name !== "String" && !(l.header === null && l.ready === undefined))
    .map((l) => completion(l.doc, l.header, l.header && sk.includes.includes(l.header) ? 5 : 0));
  const taken = new Set(own.map((c) => c.label));
  return {
    from,
    options: [...own, ...LANGUAGE.filter((c) => !taken.has(c.label) && !((c.label === "setup" || c.label === "loop") && has(c.label))), ...libraries],
    validFor: /^#?\w*$/,
  };
}
