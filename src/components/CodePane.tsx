"use client";

import { runScopeHandlers, type EditorView } from "@codemirror/view";
import { useEffect, useState } from "react";
import { checkSketch, type Hint } from "@/sketch/check";
import { readSketch, sketchFileName } from "@/sketch/file";
import { tidy } from "@/sketch/format";
import { useStore } from "@/store";
import Editor from "./Editor";

const SIZES = [11, 12, 13.5, 15, 17, 19, 22, 26];
const SIZE_KEY = "simulator.editor.v1";

function savedSize(): number {
  try {
    const size = (JSON.parse(localStorage.getItem(SIZE_KEY) ?? "null") as { size?: number } | null)?.size;
    return size && SIZES.includes(size) ? size : 13.5;
  } catch {
    return 13.5;
  }
}

/** Look the sketch over once typing pauses, and whenever the bench changes. */
function useSketchCheck(): { code: string; hints: Hint[] } {
  const code = useStore((s) => s.code);
  const doc = useStore((s) => s.doc);
  const [found, setFound] = useState<{ code: string; hints: Hint[] }>({ code: "", hints: [] });
  useEffect(() => {
    const id = setTimeout(() => {
      let hints: Hint[] = [];
      try {
        hints = checkSketch(code, doc);
      } catch {
        /* a hint is never worth breaking the editor for */
      }
      setFound({ code, hints });
    }, 500);
    return () => clearTimeout(id);
  }, [code, doc]);
  return found;
}

function find(view: EditorView) {
  const mac = /Mac|iPhone|iPad/.test(navigator.platform);
  runScopeHandlers(view, new KeyboardEvent("keydown", { key: "f", ctrlKey: !mac, metaKey: mac }), "editor");
}

function tidyUp(view: EditorView) {
  const { doc } = view.state;
  const lines = tidy(doc.toString()).split("\n");
  const changes = [];
  for (let n = 1; n <= doc.lines; n++) {
    const line = doc.line(n), next = lines[n - 1];
    if (line.text === next) continue;
    // Change only the ends of the line, so the cursor stays where it was.
    const lead = /^\s*/.exec(line.text)![0].length, body = line.text.trim().length;
    const pad = next.trim() ? /^\s*/.exec(next)![0] : "";
    changes.push({ from: line.from, to: line.from + lead, insert: pad });
    if (body && lead + body < line.length) changes.push({ from: line.from + lead + body, to: line.to });
  }
  if (changes.length) view.dispatch({ changes, userEvent: "input.indent" });
  useStore.getState().say(changes.length ? "Tidied up the indentation." : "This sketch is already tidy.");
}

function download() {
  const { code, project } = useStore.getState();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([code], { type: "text/plain" }));
  a.download = sketchFileName(project.name);
  a.click();
  URL.revokeObjectURL(a.href);
}

async function open(view: EditorView, file: File | undefined) {
  if (!file) return;
  const { say } = useStore.getState();
  if (file.size > 500_000) return say("That file is too large to be a sketch.");
  const got = readSketch(await file.text());
  if (!got.ok) return say(got.error);
  view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: got.code }, selection: { anchor: 0 }, scrollIntoView: true });
  say(`Opened ${file.name}. Undo in the editor brings the old sketch back.`);
}

function HintList({ hints, view }: { hints: Hint[]; view: EditorView | null }) {
  const show = (h: Hint) => {
    if (!view || h.from === undefined) return;
    const end = view.state.doc.length;
    view.dispatch({ selection: { anchor: Math.min(h.from, end), head: Math.min(h.to ?? h.from, end) }, scrollIntoView: true });
    view.focus();
  };
  return (
    <ul className="hints" id="sketch-hints" aria-label="Sketch check">
      {hints.map((h, i) => (
        <li key={i}>
          {h.line ? <button type="button" onClick={() => show(h)}>Line {h.line}</button> : <b>Bench</b>}
          <span>{h.message}</span>
        </li>
      ))}
    </ul>
  );
}

export default function CodePane() {
  const [view, setView] = useState<EditorView | null>(null);
  const [size, setSize] = useState(savedSize);
  const [listOpen, setListOpen] = useState(false);
  const found = useSketchCheck();
  const n = found.hints.length;

  const resize = (by: number) => {
    const next = SIZES[Math.min(SIZES.length - 1, Math.max(0, SIZES.indexOf(size) + by))];
    setSize(next);
    try {
      localStorage.setItem(SIZE_KEY, JSON.stringify({ size: next }));
    } catch {
      /* storage unavailable: the size lasts for this visit */
    }
  };

  return (
    <>
      <div className="code-tools" role="toolbar" aria-label="Sketch tools">
        <button type="button" onClick={() => view && find(view)} title="Find and replace (Ctrl+F)">Find</button>
        <button type="button" onClick={() => view && tidyUp(view)} title="Fix the indentation (Shift+Alt+F)">Tidy up</button>
        <span className="code-size">
          <button type="button" onClick={() => resize(-1)} disabled={size === SIZES[0]} aria-label="Smaller text" title="Smaller text">A−</button>
          <button type="button" onClick={() => resize(1)} disabled={size === SIZES.at(-1)} aria-label="Larger text" title="Larger text">A+</button>
        </span>
        <label title="Open a sketch from this computer">
          Open
          <input
            type="file" accept=".ino,.pde,.cpp,.txt" aria-label="Open a sketch file"
            onChange={(e) => {
              if (view) void open(view, e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>
        <button type="button" onClick={download} title="Save the sketch as an .ino file for the Arduino IDE">Download</button>
        <button type="button" className={`hint-count${n ? " has-hints" : ""}`} disabled={!n} aria-expanded={listOpen && n > 0} aria-controls="sketch-hints" onClick={() => setListOpen(!listOpen)} title="Sketch check looks for common mistakes as you type">
          {n ? `${n} hint${n > 1 ? "s" : ""}` : "No hints"}
        </button>
      </div>
      <div className="editor" style={{ "--code-size": `${size}px` } as React.CSSProperties}>
        <Editor found={found} size={size} onView={setView} onTidy={tidyUp} />
      </div>
      {listOpen && n > 0 && <HintList hints={found.hints} view={view} />}
    </>
  );
}
