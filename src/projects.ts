import type { Build } from "./store";
import { CATALOG } from "./sim/catalog";
import type { Doc } from "./sim/model";

/** What the list of projects shows. */
export interface ProjectMeta {
  id: string;
  name: string;
  /** When it was last changed, in ms since 1970. */
  updated: number;
  /** False for something just opened and not changed yet, so opening another thing may take its place. */
  touched: boolean;
  parts: number;
  hasBoard: boolean;
  /** The lesson being followed on this bench, so it can be picked up again. */
  lesson: { id: string; step: number } | null;
}

export interface SavedSketch {
  code: string;
  builtCode: string | null;
  hex: string | null;
  build?: Build;
}

const INDEX = "simulator.projects.v1";
const CURRENT = "simulator.current.v1";
const docKey = (id: string) => `simulator.project.${id}.doc`;
const sketchKey = (id: string) => `simulator.project.${id}.sketch`;
/** Where the single bench lived before there were projects. */
const OLD_DOC = "simulator.doc.v1";
const OLD_SKETCH = "simulator.sketch.v1";

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function parse(raw: string | null): unknown {
  try {
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/** A saved bench, without parts this version does not know or wires left dangling by that. */
function readDoc(raw: string | null): Doc | null {
  const d = parse(raw);
  if (!isObj(d) || !Array.isArray(d.parts) || !Array.isArray(d.wires)) return null;
  const doc = d as unknown as Doc;
  const parts = doc.parts.filter((p) => isObj(p) && Object.hasOwn(CATALOG, p.type) && isObj(p.props));
  const ids = new Set(parts.map((p) => p.id));
  return { parts, wires: doc.wires.filter((w) => isObj(w) && ids.has(w.a?.part) && ids.has(w.b?.part)) };
}

function readSketch(raw: string | null): SavedSketch | null {
  const k = parse(raw);
  if (!isObj(k) || typeof k.code !== "string") return null;
  const hex = typeof k.hex === "string" ? k.hex : null;
  const builtCode = typeof k.builtCode === "string" ? k.builtCode : null;
  const build = isObj(k.build) && k.build.status === "ok" ? (k.build as unknown as Build) : undefined;
  return { code: k.code, builtCode, hex, build: hex ? build : undefined };
}

/**
 * Projects kept in the browser. Every write reads the list afresh, so two open tabs add to it
 * rather than overwriting each other; see savedElsewhere in the store for two tabs on one project. Methods that write return false if the browser refused.
 */
export class ProjectShelf {
  constructor(private store: () => Store | null) {}

  private get(key: string): string | null {
    try {
      return this.store()?.getItem(key) ?? null;
    } catch {
      return null;
    }
  }
  private put(key: string, value: string): boolean {
    try {
      const s = this.store();
      s?.setItem(key, value);
      return !!s;
    } catch {
      return false;
    }
  }

  /** Every project, most recently changed first. */
  list(): ProjectMeta[] {
    const raw = parse(this.get(INDEX));
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((m): m is ProjectMeta => isObj(m) && typeof m.id === "string" && typeof m.name === "string")
      .map((m) => ({
        id: m.id, name: m.name, updated: Number(m.updated) || 0, touched: m.touched !== false, parts: Number(m.parts) || 0, hasBoard: !!m.hasBoard,
        lesson: isObj(m.lesson) && typeof m.lesson.id === "string" && Number.isInteger(m.lesson.step) ? m.lesson : null,
      }))
      .sort((a, b) => b.updated - a.updated);
  }

  saveMeta(meta: ProjectMeta): boolean {
    return this.put(INDEX, JSON.stringify([meta, ...this.list().filter((m) => m.id !== meta.id)]));
  }
  saveDoc(id: string, doc: Doc): boolean {
    return this.put(docKey(id), JSON.stringify(doc));
  }
  saveSketch(id: string, sketch: SavedSketch): boolean {
    return this.put(sketchKey(id), JSON.stringify(sketch));
  }
  read(id: string): { doc: Doc; sketch: SavedSketch | null } | null {
    const doc = readDoc(this.get(docKey(id)));
    return doc && { doc, sketch: readSketch(this.get(sketchKey(id))) };
  }
  /** Whether a storage key is the list, or belongs to this project. */
  holds(key: string, id: string): boolean {
    return key === INDEX || key === docKey(id) || key === sketchKey(id);
  }
  remove(id: string) {
    try {
      this.store()?.removeItem(docKey(id));
      this.store()?.removeItem(sketchKey(id));
    } catch {
      /* storage unavailable */
    }
    this.put(INDEX, JSON.stringify(this.list().filter((m) => m.id !== id)));
  }

  get current(): string | null {
    return this.get(CURRENT);
  }
  set current(id: string | null) {
    this.put(CURRENT, id ?? "");
  }

  /** The bench saved by versions that kept only one. It is read, never changed. */
  old(): { doc: Doc; sketch: SavedSketch | null } | null {
    const doc = readDoc(this.get(OLD_DOC));
    return doc && { doc, sketch: readSketch(this.get(OLD_SKETCH)) };
  }
}

export const shelf = new ProjectShelf(() => (typeof localStorage === "undefined" ? null : localStorage));
