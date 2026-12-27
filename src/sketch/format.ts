import { ensureSyntaxTree, indentRange } from "@codemirror/language";
import { EditorState, type ChangeSpec } from "@codemirror/state";
import { cpp } from "@codemirror/lang-cpp";

/** Lines inside a block comment or a preprocessor line: their spacing is the writer's own. */
function leaveAlone(state: EditorState, tree: NonNullable<ReturnType<typeof ensureSyntaxTree>>): Set<number> {
  const out = new Set<number>();
  tree.iterate({
    enter(n) {
      if (n.name !== "BlockComment" && n.name !== "RawString" && n.name !== "PreprocDirective") return;
      const first = state.doc.lineAt(n.from).number;
      const last = state.doc.lineAt(Math.max(n.from, n.to - 1)).number;
      for (let l = n.name === "PreprocDirective" ? first : first + 1; l <= last; l++) out.add(l);
    },
  });
  return out;
}

/**
 * Tidy a sketch: indent every line by how deep it is nested, two spaces at a time, and drop
 * spaces at the ends of lines. Words, line breaks and spacing within a line stay as written.
 */
export function tidy(code: string): string {
  let state = EditorState.create({ doc: code, extensions: [cpp()] });
  const tree = ensureSyntaxTree(state, state.doc.length, 2000);
  if (!tree) return code;
  state = state.update({}).state; // the first state only knows the start of a long sketch
  const keep = leaveAlone(state, tree);
  const changes: ChangeSpec[] = [];
  indentRange(state, 0, state.doc.length).iterChanges((from, to, _f, _t, text) => {
    if (!keep.has(state.doc.lineAt(from).number)) changes.push({ from, to, insert: text });
  });
  const indented = state.update({ changes }).state.doc.toString();
  return indented.split("\n").map((l) => l.trimEnd()).join("\n");
}
