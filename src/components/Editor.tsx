"use client";

import { acceptCompletion, autocompletion } from "@codemirror/autocomplete";
import { cpp } from "@codemirror/lang-cpp";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { forEachDiagnostic, setDiagnostics, lintGutter, type Diagnostic as CmDiagnostic } from "@codemirror/lint";
import { Prec } from "@codemirror/state";
import { EditorView, hoverTooltip, keymap } from "@codemirror/view";
import { tags as t } from "@lezer/highlight";
import CodeMirror from "@uiw/react-codemirror";
import { useEffect, useMemo, useRef } from "react";
import type { Hint } from "@/sketch/check";
import { complete, helpAt, renderHelp } from "@/sketch/complete";
import { useStore } from "@/store";

const theme = EditorView.theme({
  "&": { height: "100%", fontSize: "var(--code-size, 13.5px)", backgroundColor: "var(--surface)", color: "var(--ink)" },
  ".cm-scroller": { fontFamily: "var(--font-mono)", lineHeight: "1.6" },
  ".cm-content": { padding: "10px 0" },
  ".cm-gutters": { backgroundColor: "var(--surface)", color: "var(--ink-3)", border: "none", paddingLeft: "4px" },
  ".cm-activeLine": { backgroundColor: "var(--bg)" },
  ".cm-activeLineGutter": { backgroundColor: "var(--bg)", color: "var(--ink-2)" },
  "&.cm-focused": { outline: "none" },
  "&.cm-focused .cm-cursor": { borderLeftColor: "var(--accent)" },
  ".cm-selectionBackground, &.cm-focused .cm-selectionBackground": { backgroundColor: "var(--accent-wash) !important" },
  ".cm-tooltip": { border: "1px solid var(--line-strong)", borderRadius: "8px", backgroundColor: "var(--surface)", color: "var(--ink)", fontFamily: "var(--font-sans)" },
  ".cm-panels": { backgroundColor: "var(--sunk)", color: "var(--ink)" },
  ".cm-textfield": { backgroundColor: "var(--surface)", color: "var(--ink)", border: "1px solid var(--line-strong)" },
  ".cm-button": { backgroundImage: "none", backgroundColor: "var(--surface)", color: "var(--ink)", border: "1px solid var(--line-strong)" },
  ".cm-diagnostic-error": { borderLeft: "3px solid var(--danger)" },
  ".cm-diagnostic-info": { borderLeft: "3px solid #c9973a" },
  ".cm-diagnostic": { padding: "7px 10px", maxWidth: "min(420px, 86vw)", fontSize: "14px", lineHeight: "1.4" },
});

const highlight = HighlightStyle.define([
  { tag: [t.keyword, t.controlKeyword, t.operatorKeyword, t.modifier], color: "var(--syn-keyword)", fontWeight: "500" },
  { tag: [t.typeName, t.standard(t.typeName)], color: "var(--syn-type)" },
  { tag: [t.string, t.character], color: "var(--syn-string)" },
  { tag: [t.number, t.bool, t.null], color: "var(--syn-number)" },
  { tag: [t.lineComment, t.blockComment], color: "var(--syn-comment)", fontStyle: "italic" },
  { tag: [t.function(t.variableName), t.function(t.propertyName)], color: "var(--syn-call)" },
  { tag: [t.macroName, t.processingInstruction, t.meta], color: "var(--syn-type)" },
]);

const BASIC = { foldGutter: false, highlightActiveLine: true, autocompletion: false };

/** Kept outside the component: a new list on each keystroke would restart the suggestions. */
const extensions = [
  cpp(), theme, syntaxHighlighting(highlight), lintGutter(),
  autocompletion({ override: [complete], icons: false, tooltipClass: () => "code-suggest" }),
  Prec.highest(keymap.of([{ key: "Tab", run: acceptCompletion }])),
  hoverTooltip((view, pos) => {
    const got = helpAt(view.state, pos);
    return got && { pos: got.from, end: got.to, above: true, create: () => ({ dom: renderHelp(got.help) }) };
  }),
  EditorView.contentAttributes.of({ "aria-label": "Arduino sketch" }),
];

const COMPILER = "compiler";

/** Show compiler errors and hints. Without new errors, the ones shown stay, wherever edits have moved them. */
function mark(v: EditorView, errors: CmDiagnostic[] | null, hints: Hint[]) {
  const end = v.state.doc.length;
  let kept = errors;
  if (!kept) {
    kept = [];
    forEachDiagnostic(v.state, (d, from, to) => {
      if (d.source === COMPILER) kept!.push({ ...d, from, to });
    });
  }
  const notes: CmDiagnostic[] = hints
    .filter((h) => h.from !== undefined)
    .map((h) => ({ from: Math.min(h.from!, end), to: Math.min(h.to!, end), severity: "info", message: h.message, markClass: "code-hint" }));
  v.dispatch(setDiagnostics(v.state, [...kept, ...notes]));
}

interface Props {
  /** What the sketch check found, and the sketch it was looking at. */
  found: { code: string; hints: Hint[] };
  size: number;
  onView: (view: EditorView) => void;
  onTidy: (view: EditorView) => void;
}

export default function Editor({ found, size, onView, onTidy }: Props) {
  const code = useStore((s) => s.code);
  const setCode = useStore((s) => s.setCode);
  const diagnostics = useStore((s) => s.build.diagnostics);
  const view = useRef<EditorView | null>(null);
  const all = useMemo(() => [...extensions, keymap.of([{ key: "Shift-Alt-f", run: (v) => (onTidy(v), true) }])], [onTidy]);

  // Show compiler errors as underlines and gutter markers. Hints about the old text come back with the next check.
  useEffect(() => {
    const v = view.current;
    if (!v) return;
    const marks: CmDiagnostic[] = diagnostics
      .filter((d) => d.file === "sketch.ino")
      .map((d) => {
        const line = v.state.doc.line(Math.min(Math.max(1, d.line), v.state.doc.lines));
        const from = Math.min(line.to, line.from + Math.max(0, d.column - 1));
        const end = /^\w+/.exec(v.state.sliceDoc(from, line.to));
        return { from, to: end ? from + end[0].length : Math.max(from, line.to), severity: d.severity, message: d.message, source: COMPILER };
      });
    mark(v, marks, []);
  }, [diagnostics]);

  useEffect(() => {
    const v = view.current;
    if (v && v.state.doc.toString() === found.code) mark(v, null, found.hints);
  }, [found, diagnostics]);

  // The editor has to measure its lines again after a change of size.
  useEffect(() => view.current?.requestMeasure(), [size]);

  return (
    <CodeMirror
      value={code}
      height="100%"
      // The colours are ours; the component's own light theme would paint a white background over them.
      theme="none"
      basicSetup={BASIC}
      extensions={all}
      onChange={setCode}
      onCreateEditor={(v) => {
        view.current = v;
        onView(v);
      }}
    />
  );
}
