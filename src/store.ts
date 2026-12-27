"use client";

import { create } from "zustand";
import { buzz } from "./audio";
import { CATALOG, HOLES, type PartType } from "./sim/catalog";
import { sim } from "./sim/client";
import type { Snapshot } from "./sim/engine";
import { EXAMPLES, type Example } from "./sim/examples";
import { bundledHex } from "./sim/bundled";
import { challengeById } from "./challenges";
import { TRACE_FRAMES } from "./challenges/goals";
import { frameOf } from "./lessons/frame";
import { evaluateStep, type StepResult } from "./lessons/evaluate";
import { addFrame } from "./lessons/trace";
import { lessonById, solutionChain } from "./lessons";
import { copyParts, moveParts, pasteClip, removeParts, type Clip } from "./edit";
import { shelf, type ProjectMeta } from "./projects";
import { buildNets, type Nets } from "./lessons/nets";
import type { Frame } from "./lessons/types";
import { describeBench } from "./tutor/describe";
import { isOffline, reach } from "./offline/net";
import { LIMITS, type Project } from "./share/sanitize";
import { stampLines } from "./sketch/serial";
import {
  collides, holeMap, occupiedHoles, refPos, WIRE_COLORS,
  type Doc, type Part, type PinRef, type Rot,
} from "./sim/model";

export type Selection = { kind: "part" | "wire"; id: string } | null;

export interface Diagnostic {
  file: string;
  line: number;
  column: number;
  severity: "error" | "warning";
  message: string;
}

export interface TutorMessage {
  role: "user" | "assistant";
  content: string;
  /** The reply is an error message, not an answer: it is not sent back as conversation history. */
  error?: boolean;
}

export interface Build {
  status: "idle" | "building" | "ok" | "error";
  diagnostics: Diagnostic[];
  /** A message that is not tied to a line, such as "compile service unreachable". */
  message?: string;
  flash?: number;
  ram?: number;
  flashMax?: number;
  ramMax?: number;
  /** The program came from the bundled examples rather than the compiler. */
  bundled?: boolean;
}

/** One step of history. The sketch is recorded only when the step changed it too. */
interface Step {
  doc: Doc;
  code?: string;
}

export const SERIAL_LIMIT = 30_000;

interface State {
  doc: Doc;
  past: Step[];
  future: Step[];
  selection: Selection;
  /** Every part selected, when there is more than one. See `selectedParts`. */
  group: string[];
  running: boolean;
  snapshot: Snapshot | null;
  /** Animation phase per wire for the current-flow overlay. */
  flow: Record<string, number>;
  pressed: Set<string>;
  showFlow: boolean;
  sound: boolean;
  /** First end of a wire being drawn. */
  wiring: PinRef | null;
  /** Part type being dragged out of the drawer. */
  placing: PartType | null;
  toast: { text: string; key: number } | null;
  /** Bumped to ask the canvas to frame the whole circuit. */
  fitTick: number;

  /* ----- sketch ----- */
  code: string;
  /** The source that is currently flashed on the board; differs from `code` after edits. */
  builtCode: string | null;
  hex: string | null;
  build: Build;
  serial: string;
  /** When each line of `serial` began, in simulated seconds. */
  serialTimes: number[];
  /** How well this device keeps up with the chosen pace, from the worker (1 is fully). */
  speed: number;
  /** Slow motion: simulated seconds per real second. 1 is real time. */
  pace: number;
  dockOpen: boolean;
  dockTab: "code" | "serial" | "plotter";
  dockH: number;

  /* ----- projects ----- */
  /** The project on the bench. Everything done to it is saved as it happens. */
  project: ProjectMeta;
  projects: ProjectMeta[];
  projectsOpen: boolean;
  openProjects(open: boolean): void;
  newProject(): void;
  openProject(id: string): void;
  renameProject(id: string, name: string): void;
  duplicateProject(id: string): void;
  deleteProject(id: string): void;

  /* ----- lessons ----- */
  /** The lesson being followed. `step` equals the step count once the lesson is finished. */
  lesson: { id: string; step: number } | null;
  /** Step numbers finished, per lesson, kept between visits. */
  lessonDone: Record<string, number[]>;
  stepResult: StepResult | null;
  /** The step's goals have all been met at least once, so the card does not flip back. */
  stepComplete: boolean;
  hintOpen: boolean;
  libraryOpen: boolean;
  libraryTab: "lessons" | "challenges";
  /** Recent frames, for goals about what happened (kept only during a lesson). */
  trace: Frame[];

  /* ----- tutor ----- */
  tutorOpen: boolean;
  tutorMessages: TutorMessage[];
  tutorBusy: boolean;
  /** Whether the server has a key; null until asked. */
  tutorConfigured: boolean | null;
  openTutor(open: boolean): void;
  askTutor(question: string): Promise<void>;
  stopTutor(): void;
  clearTutor(): void;

  /* ----- sharing ----- */
  shareOpen: boolean;
  guideOpen: boolean;
  openGuide(open: boolean): void;
  schematicOpen: boolean;
  openSchematic(open: boolean): void;
  /** A project from a link or file, waiting for the person to say yes. */
  incoming: { project: Project; source: "link" | "file"; dropped: string[] } | null;
  openShare(open: boolean): void;
  offerProject(incoming: { project: Project; source: "link" | "file"; dropped: string[] } | null): void;
  acceptIncoming(): void;

  openLibrary(open: boolean, tab?: State["libraryTab"]): void;
  startLesson(id: string, step?: number): void;
  exitLesson(): void;
  lessonGo(step: number): void;
  lessonShowMe(): void;
  evaluateLesson(): void;
  setCode(code: string): void;
  upload(): Promise<void>;
  toggleRun(): Promise<void>;
  loadExample(example: Example): void;
  restore(): void;
  /** Another tab wrote this storage key: take over what it did to the project that is open here. */
  savedElsewhere(key: string | null): void;
  applyFrame(frame: { snapshot: Snapshot; serial: string; speed: number }): void;
  sendSerial(text: string): void;
  clearSerial(): void;

  /** Replace the bench as one undoable step; pass `code` when the step replaces the sketch too. */
  commit(doc: Doc, code?: string): void;
  undo(): void;
  redo(): void;
  select(sel: Selection): void;
  addPart(type: PartType, x: number, y: number): string | null;
  /** Move a part (and anything riding on it) to a new position; false if blocked. */
  movePart(id: string, x: number, y: number, from: Doc): boolean;
  /** Shift the selected parts by whole grid steps. */
  nudge(dx: number, dy: number): void;
  /** Add a part to the selection, or take it out. */
  toggleSelected(id: string): void;
  selectParts(ids: string[]): void;
  copySelected(): boolean;
  paste(): void;
  duplicateSelected(): void;
  rotateSelected(): void;
  deleteSelected(): void;
  setProp(id: string, key: string, value: number | string, record?: boolean): void;
  setWireColor(id: string, color: string): void;
  pinClicked(ref: PinRef): void;
  cancelWire(): void;
  setPressed(id: string, down: boolean): void;
  setRunning(on: boolean): void;
  setPace(pace: number): void;
  /** While paused, move the simulation on by one millisecond. */
  stepOnce(): void;
  resetSim(): void;
  replacePart(id: string): void;
  say(text: string): void;
  set(partial: Partial<State>): void;
}

const DEFAULT_CODE = `void setup() {\n  // runs once\n}\n\nvoid loop() {\n  // runs forever\n}\n`;
const LESSON_KEY = "simulator.lessons.v1";
let netsCache: { doc: Doc | null; nets: Nets } = { doc: null, nets: { net: () => undefined, resolve: () => [], groups: () => [] } };
let tutorAbort: AbortController | null = null;
/** Goes up whenever a different bench or sketch is put down, so late answers about the old one are dropped. */
let benchTick = 0;
let clipboard: Clip | null = null;
let storageWarned = false;
let idCounter = 0;
const newId = (prefix: string) => `${prefix}${Date.now().toString(36)}${(idCounter++).toString(36)}`;

function initialDoc(): Doc {
  return structuredClone(EXAMPLES[0].doc);
}

const blankMeta = (name: string): ProjectMeta => ({ id: newId("b"), name, updated: Date.now(), touched: false, parts: 0, hasBoard: false, lesson: null });

/** The selected parts: a group, a single part, or none. */
export function selectedParts(s: Pick<State, "selection" | "group">): string[] {
  if (s.selection?.kind !== "part") return [];
  return s.group.includes(s.selection.id) ? s.group : [s.selection.id];
}

function saveLessons(s: { lessonDone: Record<string, number[]> }) {
  try {
    // Another tab may have finished other steps since this one read the list.
    const kept = (JSON.parse(localStorage.getItem(LESSON_KEY) ?? "null") as { done?: Record<string, number[]> } | null)?.done ?? {};
    const done = { ...kept };
    for (const [id, steps] of Object.entries(s.lessonDone)) done[id] = [...new Set([...(kept[id] ?? []), ...steps])];
    localStorage.setItem(LESSON_KEY, JSON.stringify({ done }));
  } catch {
    /* storage unavailable */
  }
}

/**
 * A wire end must land in a free hole. If the clicked spot is taken (or is a
 * part lead already seated in the board), use the nearest free hole on the
 * same strip, which is electrically the same point.
 */
function resolveEnd(doc: Doc, ref: PinRef): PinRef | null {
  const pos = refPos(doc, ref);
  if (!pos) return null;
  const holes = holeMap(doc);
  const here = holes.get(`${pos[0]},${pos[1]}`);
  if (!here) return ref; // a free-standing part pin
  const taken = occupiedHoles(doc);
  if (!taken.has(`${pos[0]},${pos[1]}`)) return { part: here.board.id, pin: here.holeId };
  const board = here.board;
  const options = HOLES.filter((h) => h.strip === here.strip && !taken.has(`${board.x + h.x},${board.y + h.y}`));
  if (!options.length) return null;
  options.sort(
    (a, b) =>
      Math.hypot(board.x + a.x - pos[0], board.y + a.y - pos[1]) - Math.hypot(board.x + b.x - pos[0], board.y + b.y - pos[1]),
  );
  return { part: board.id, pin: options[0].id };
}

export const useStore = create<State>((set, get) => {
  /* ----- saving ----- */
  /** Which parts of the open project the browser refused to save, last time. */
  const unsaved = new Set<"doc" | "sketch" | "meta">();
  /** The project whose loss has been warned about, so asking again means yes. */
  let warnedOf = "";
  const saved = (what: "doc" | "sketch" | "meta", ok: boolean) => {
    if (ok) unsaved.delete(what);
    else unsaved.add(what);
    if (ok || storageWarned || typeof window === "undefined") return;
    storageWarned = true;
    get().say("This browser is not saving your work. Download it from Share to keep a copy.");
  };
  const saveMeta = (change: Partial<ProjectMeta> = {}) => {
    const { doc, project } = get();
    const next: ProjectMeta = {
      ...project, updated: Date.now(), parts: doc.parts.filter((p) => p.type !== "breadboard").length, hasBoard: doc.parts.some((p) => p.type === "uno"), ...change,
    };
    set({ project: next });
    saved("meta", shelf.saveMeta(next));
  };
  const saveDoc = (touched = true) => {
    const { doc, project } = get();
    saved("doc", shelf.saveDoc(project.id, doc));
    saveMeta(touched ? { touched: true } : {});
  };
  const saveSketch = () => {
    const { code, builtCode, hex, build, project } = get();
    saved("sketch", shelf.saveSketch(project.id, { code, builtCode, hex, build: build.status === "ok" ? build : undefined }));
  };
  /** Whether something else may be put on the bench. Work that will not save is only given up when asked twice. */
  const mayLeave = () => {
    const { project } = get();
    if (!project.touched || !unsaved.size || warnedOf === project.id) return true;
    saveDoc();
    saveSketch();
    if (!unsaved.size) return true;
    warnedOf = project.id;
    get().say(`“${project.name}” could not be saved and would be lost. Download it from Share, or do that again to go on without it.`);
    return false;
  };
  /** Say what was opened, unless there is a more important message about it not being saved. */
  const sayOpened = (text: string) => {
    if (!unsaved.size) get().say(text);
  };

  /**
   * Put a bench and its sketch down, stopped and at time zero. Anything still under way for the
   * old one (a compile, a program being fetched) is forgotten. Without a saved program, a sketch
   * that is one of the bundled ones gets its program loaded straight away.
   */
  const lay = (doc: Doc, code: string, program?: { hex: string; builtCode: string; build?: Build } | null) => {
    const tick = ++benchTick;
    get().setRunning(false);
    sim.reset();
    sim.send({ t: "doc", doc });
    sim.send({ t: "program", hex: null });
    if (program) sim.send({ t: "program", hex: program.hex });
    set({
      doc, code, selection: null, group: [], wiring: null, snapshot: null, flow: {}, pressed: new Set(), serial: "", trace: [],
      hex: program?.hex ?? null, builtCode: program?.builtCode ?? null, build: program?.build ?? { status: "idle", diagnostics: [] },
    });
    if (program) return;
    void bundledHex(code).then((hex) => {
      if (!hex || tick !== benchTick || get().builtCode !== null || get().code !== code) return;
      sim.send({ t: "program", hex });
      set({ hex, builtCode: code, build: { status: "ok", diagnostics: [], bundled: true } });
      saveSketch();
      get().evaluateLesson();
    });
  };

  /** Open something as a project of its own, in place of the current one only if that was never changed. */
  const layProject = (name: string, doc: Doc, code: string, change: Partial<ProjectMeta> = {}) => {
    const old = get().project;
    const lost = unsaved.size > 0;
    lay(structuredClone(doc), code);
    // Another tab may have changed what this one only looked at.
    const kept = old.touched || shelf.list().some((p) => p.id === old.id && p.touched);
    set({
      past: [], future: [], project: { ...blankMeta(name), ...(kept ? {} : { id: old.id }), ...change },
      lesson: change.lesson ?? null, stepResult: null, stepComplete: false, hintOpen: false, fitTick: get().fitTick + 1,
    });
    shelf.current = get().project.id;
    saveDoc(false);
    saveSketch();
    return kept && !lost ? old : null;
  };
  const keptNote = (old: ProjectMeta | null) => (old ? ` “${old.name}” is saved in Projects.` : "");
  /** "Blink", or "Blink 2" if there is one already. */
  const freeName = (name: string, except?: string) => {
    const names = new Set(shelf.list().filter((p) => p.id !== except).map((p) => p.name));
    let n = name;
    for (let i = 2; names.has(n); i++) n = `${name} ${i}`;
    return n;
  };
  const setLesson = (lesson: State["lesson"]) => {
    set({ lesson });
    saveMeta({ lesson });
  };

  return {
  doc: initialDoc(),
  past: [],
  future: [],
  selection: null,
  group: [],
  running: false,
  snapshot: null,
  flow: {},
  pressed: new Set(),
  showFlow: true,
  sound: true,
  wiring: null,
  placing: null,
  toast: null,
  fitTick: 0,

  code: DEFAULT_CODE,
  builtCode: null,
  hex: null,
  build: { status: "idle", diagnostics: [] },
  serial: "",
  serialTimes: [],
  speed: 1,
  pace: 1,
  dockOpen: false,
  dockTab: "code",
  dockH: 320,

  shareOpen: false,
  guideOpen: false,
  schematicOpen: false,
  incoming: null,
  tutorOpen: false,
  tutorMessages: [],
  tutorBusy: false,
  tutorConfigured: null,

  project: { id: "first", name: "My first circuit", updated: 0, touched: false, parts: 0, hasBoard: false, lesson: null },
  projects: [],
  projectsOpen: false,

  lesson: null,
  lessonDone: {},
  stepResult: null,
  stepComplete: false,
  hintOpen: false,
  libraryOpen: false,
  libraryTab: "lessons",
  trace: [],

  set: (partial) => set(partial),

  openProjects: (projectsOpen) => set({ projectsOpen, projects: shelf.list() }),

  newProject: () => {
    if (!mayLeave()) return;
    const board = EXAMPLES[0].doc.parts.find((p) => p.type === "breadboard")!;
    const old = layProject(freeName("Untitled", get().project.touched ? undefined : get().project.id), { parts: [structuredClone(board)], wires: [] }, DEFAULT_CODE);
    set({ projectsOpen: false });
    sayOpened(`New project.${keptNote(old)}`);
  },

  openProject: (id) => {
    if (id === get().project.id) return set({ projectsOpen: false });
    const meta = shelf.list().find((p) => p.id === id);
    const data = shelf.read(id);
    if (!meta || !data) {
      set({ projects: shelf.list() });
      return get().say("That project could not be read.");
    }
    if (!mayLeave()) return;
    unsaved.clear();
    const k = data.sketch;
    lay(data.doc, k?.code ?? DEFAULT_CODE, k?.hex && k.builtCode !== null ? { hex: k.hex, builtCode: k.builtCode, build: k.build } : null);
    const lesson = meta.lesson && lessonById(meta.lesson.id) ? meta.lesson : null;
    set({
      project: meta, past: [], future: [], projectsOpen: false, lesson, stepResult: null, stepComplete: false, hintOpen: false,
      fitTick: get().fitTick + 1, ...(data.doc.parts.some((p) => p.type === "uno") ? { dockOpen: true, dockTab: "code" as const } : {}),
    });
    shelf.current = id;
    get().evaluateLesson();
  },

  renameProject: (id, name) => {
    const clean = name.trim().slice(0, 60);
    const meta = shelf.list().find((p) => p.id === id);
    if (!clean || !meta || meta.name === clean) return;
    if (id === get().project.id) saveMeta({ name: clean, touched: true });
    else if (!shelf.saveMeta({ ...meta, name: clean, touched: true })) get().say("There is no room left in this browser to save the name.");
    set({ projects: shelf.list() });
  },

  duplicateProject: (id) => {
    const meta = shelf.list().find((p) => p.id === id);
    const data = shelf.read(id);
    if (!meta || !data) return;
    const copy: ProjectMeta = { ...meta, id: newId("b"), name: freeName(`${meta.name} copy`), updated: Date.now(), touched: true };
    const ok = shelf.saveDoc(copy.id, data.doc) && (!data.sketch || shelf.saveSketch(copy.id, data.sketch)) && shelf.saveMeta(copy);
    if (!ok) {
      shelf.remove(copy.id);
      get().say("There is no room left in this browser to save a copy.");
    }
    set({ projects: shelf.list() });
  },

  deleteProject: (id) => {
    shelf.remove(id);
    if (id === get().project.id) {
      // Stop pointing at the deleted one first, so nothing saves it back.
      set({ project: { ...get().project, id: newId("b"), touched: false } });
      const next = shelf.list().find((p) => shelf.read(p.id));
      if (next) get().openProject(next.id);
      else get().newProject();
      set({ projectsOpen: true });
    }
    set({ projects: shelf.list() });
  },

  openShare: (shareOpen) => set({ shareOpen }),
  openGuide: (guideOpen) => set({ guideOpen, shareOpen: false }),
  openSchematic: (schematicOpen) => set({ schematicOpen, shareOpen: false }),
  offerProject: (incoming) => set({ incoming, shareOpen: false }),

  acceptIncoming: () => {
    const inc = get().incoming;
    if (!inc || !mayLeave()) return;
    const { doc, code } = inc.project;
    const old = layProject(freeName(inc.source === "link" ? "Shared circuit" : "Opened file"), doc, code || DEFAULT_CODE, { touched: true });
    set({ incoming: null, ...(doc.parts.some((p) => p.type === "uno") && code.trim() ? { dockOpen: true, dockTab: "code" as const } : {}) });
    sayOpened(`${inc.source === "link" ? "Opened the shared project." : "Opened your file."}${keptNote(old)}`);
  },

  openTutor: (tutorOpen) => {
    set({ tutorOpen });
    if (tutorOpen && get().tutorConfigured === null) {
      reach("/api/tutor")
        .then((r) => r.json())
        .then((d: { configured?: boolean }) => set({ tutorConfigured: !!d.configured }))
        .catch(() => {}); // not reachable says nothing about the key: asked again once it is
    }
  },

  stopTutor: () => tutorAbort?.abort(),

  clearTutor: () => {
    tutorAbort?.abort();
    set({ tutorMessages: [], tutorBusy: false });
  },

  askTutor: async (question) => {
    const q = question.trim();
    const st = get();
    if (!q || st.tutorBusy) return;

    // What the tutor is told: the bench as it is right now, and where the learner is in a lesson.
    const cur = st.lesson && lessonById(st.lesson.id);
    const step = cur && st.lesson && st.lesson.step < cur.steps.length ? cur.steps[st.lesson.step] : null;
    const bench = describeBench({
      doc: st.doc, snap: st.snapshot, running: st.running, code: st.code, build: st.build, serial: st.serial,
      lesson: cur && step && st.lesson
        ? { lesson: cur.title, step: st.lesson.step + 1, steps: cur.steps.length, title: step.title, body: step.body, goals: step.goals.map((g, i) => ({ label: g.label, done: !!st.stepResult?.passed[i] })) }
        : null,
    });
    const history = st.tutorMessages.filter((m) => !m.error && m.content).slice(-8).map((m) => ({ role: m.role, content: m.content.slice(0, 3900) }));

    set({ tutorMessages: [...st.tutorMessages, { role: "user", content: q }, { role: "assistant", content: "" }], tutorBusy: true });
    const write = (fn: (m: TutorMessage) => TutorMessage) =>
      set((s) => ({ tutorMessages: s.tutorMessages.map((m, i) => (i === s.tutorMessages.length - 1 ? fn(m) : m)) }));

    const controller = new AbortController();
    tutorAbort = controller;
    try {
      const res = await reach("/api/tutor", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ question: q, history, bench }),
        signal: controller.signal,
      });
      if (!res.ok || !res.body) {
        const data = (await res.json().catch(() => null)) as { error?: { kind?: string; message?: string } } | null;
        if (data?.error?.kind === "unconfigured") set({ tutorConfigured: false });
        write(() => ({ role: "assistant", content: data?.error?.message ?? "The tutor could not answer just now. Try again in a moment.", error: true }));
        return;
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const text = decoder.decode(value, { stream: true });
        if (text) write((m) => ({ ...m, content: m.content + text }));
      }
      write((m) => (m.content ? m : { role: "assistant", content: "I do not have an answer for that. Try asking in a different way.", error: true }));
    } catch (e) {
      if ((e as Error).name !== "AbortError") {
        write((m) => (m.content ? { ...m, content: `${m.content}\n\n(The answer was cut off.)` } : { role: "assistant", content: "Could not reach the tutor. Check your connection and try again.", error: true }));
      } else write((m) => (m.content ? m : { role: "assistant", content: "Stopped.", error: true }));
    } finally {
      if (tutorAbort === controller) tutorAbort = null;
      set({ tutorBusy: false });
    }
  },

  openLibrary: (libraryOpen, tab) => set({ libraryOpen, ...(libraryOpen ? { projects: shelf.list() } : {}), ...(tab ? { libraryTab: tab } : {}) }),

  startLesson: (id, step = 0) => {
    const lesson = lessonById(id);
    if (!lesson || !mayLeave()) return;
    const at = Math.max(0, Math.min(lesson.steps.length, step));
    const name = `${challengeById(id) ? "Challenge" : "Lesson"}: ${lesson.title}`;
    const here = get().project.lesson?.id === id;
    const before = shelf.list().find((p) => p.lesson?.id === id);
    if (at > 0 && !here && before) get().openProject(before.id);
    if (at > 0 && (here || before) && get().project.lesson?.id === id) {
      setLesson({ id, step: at });
      set({ stepResult: null, stepComplete: false, hintOpen: false, trace: [] });
    } else {
      // Starting in the middle with no bench to go back to: lay out what the earlier steps built.
      const state = at === 0 ? lesson.start : solutionChain(lesson)[at];
      layProject(freeName(name, get().project.touched ? undefined : get().project.id), state.doc, state.code, { lesson: { id, step: at } });
    }
    set({ libraryOpen: false, ...(lesson.track === "arduino" ? { dockOpen: true, dockTab: "code" as const } : {}) });
    get().evaluateLesson();
  },

  exitLesson: () => {
    set({ stepResult: null, stepComplete: false, trace: [] });
    setLesson(null);
  },

  lessonGo: (step) => {
    const cur = get().lesson;
    const lesson = cur && lessonById(cur.id);
    if (!cur || !lesson) return;
    setLesson({ id: cur.id, step: Math.max(0, Math.min(lesson.steps.length, step)) });
    set({ stepResult: null, stepComplete: false, hintOpen: false, trace: [] });
    get().evaluateLesson();
  },

  lessonShowMe: () => {
    const cur = get().lesson;
    const lesson = cur && lessonById(cur.id);
    if (!cur || !lesson || cur.step >= lesson.steps.length) return;
    const state = solutionChain(lesson)[cur.step + 1];
    const had = get().doc.parts.length;
    get().commit(structuredClone(state.doc), state.code);
    // New parts may land outside the view.
    if (get().doc.parts.length !== had) set({ fitTick: get().fitTick + 1 });
    get().evaluateLesson();
  },

  evaluateLesson: () => {
    const st = get();
    const cur = st.lesson;
    const lesson = cur && lessonById(cur.id);
    if (!cur || !lesson || cur.step >= lesson.steps.length) return;
    const step = lesson.steps[cur.step];
    if (netsCache.doc !== st.doc) netsCache = { doc: st.doc, nets: buildNets(st.doc) };
    const result = evaluateStep(
      step,
      { doc: st.doc, nets: netsCache.nets, snap: st.snapshot, code: st.code, build: st.build, builtCode: st.builtCode, serial: st.serial, running: st.running, trace: st.trace },
      st.stepResult?.latched,
    );
    const prev = st.stepResult;
    const same = prev && prev.done === result.done && prev.passed.every((p, i) => p === result.passed[i]) && prev.latched.every((p, i) => p === result.latched[i]);
    if (same && (st.stepComplete || !result.done)) return;
    const complete = st.stepComplete || result.done;
    set({ stepResult: result, stepComplete: complete });
    if (complete && !(st.lessonDone[lesson.id] ?? []).includes(cur.step)) {
      set({ lessonDone: { ...st.lessonDone, [lesson.id]: [...(st.lessonDone[lesson.id] ?? []), cur.step] } });
      saveLessons(get());
    }
  },

  setCode: (code) => {
    set({ code });
    saveSketch();
    // Without its bench a sketch cannot be opened again, so put that back if another tab deleted it.
    if (shelf.list().some((p) => p.id === get().project.id)) saveMeta({ touched: true });
    else saveDoc();
  },

  upload: async () => {
    const { code, build } = get();
    if (build.status === "building") return;
    const tick = benchTick;
    set({ build: { status: "building", diagnostics: [] }, dockOpen: true, dockTab: "code" });

    let data: unknown = null;
    try {
      const res = await reach("/api/compile", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sketch: code }),
      });
      data = await res.json().catch(() => null);
    } catch {
      data = null;
    }
    const reply = data as
      | { ok: true; hex: string; flash: number; ram: number; flashMax: number; ramMax: number }
      | { ok: false; diagnostics?: Diagnostic[]; message?: string }
      | null;

    if (tick !== benchTick) return; // another project was opened meanwhile

    const finish = (hex: string, build: Build) => {
      get().setRunning(false);
      sim.reset();
      sim.send({ t: "doc", doc: get().doc });
      sim.send({ t: "program", hex });
      set({ hex, builtCode: code, serial: "", build, flow: {}, snapshot: null });
      saveSketch(); // with whatever has been typed since, not the code that was sent
      get().setRunning(true);
    };

    if (reply?.ok) {
      finish(reply.hex, { status: "ok", diagnostics: [], flash: reply.flash, ram: reply.ram, flashMax: reply.flashMax, ramMax: reply.ramMax });
      return;
    }
    if (reply && !reply.ok && reply.diagnostics) {
      set({ build: { status: "error", diagnostics: reply.diagnostics } });
      return;
    }
    // No compiler reachable: the program already on the board is still good for the same sketch.
    const { hex: old, builtCode } = get();
    if (old && builtCode === code) {
      finish(old, build.status === "ok" ? build : { status: "ok", diagnostics: [] });
      return;
    }
    // And an unchanged example still runs from its bundled program.
    const bundled = await bundledHex(code);
    if (tick !== benchTick) return;
    if (bundled) {
      finish(bundled, { status: "ok", diagnostics: [], bundled: true });
      return;
    }
    set({
      build: {
        status: "error",
        diagnostics: [],
        message: (reply && !reply.ok && reply.message) || (isOffline() ? "You are offline, and this sketch has to be compiled first. Your work is saved: try again when you have a connection." : null) || "Could not reach the compiler. Check your connection, or run an unchanged example, which works without it.",
      },
    });
  },

  toggleRun: async () => {
    const st = get();
    if (st.running) {
      get().setRunning(false);
      return;
    }
    const hasBoard = st.doc.parts.some((p) => p.type === "uno");
    if (hasBoard && st.builtCode !== st.code) {
      await get().upload(); // starts the simulation when it succeeds
      return;
    }
    get().setRunning(true);
  },

  loadExample: (example) => {
    if (!mayLeave()) return;
    const { doc, sketch, title } = example;
    const old = layProject(freeName(title, get().project.touched ? undefined : get().project.id), doc, sketch ?? DEFAULT_CODE);
    if (sketch) set({ dockOpen: true, dockTab: "code" });
    if (old) sayOpened(`Opened “${title}”.${keptNote(old)}`);
  },

  savedElsewhere: (key) => {
    const { project, doc, code, past } = get();
    if (!key || !shelf.holds(key, project.id)) return;
    const meta = shelf.list().find((p) => p.id === project.id);
    const now = shelf.read(project.id);
    if (!meta || !now) return; // deleted there: it stays open here, and is saved again when changed
    if (meta.name !== project.name || meta.touched !== project.touched) set({ project: { ...project, name: meta.name, touched: meta.touched } });
    if (JSON.stringify(now.doc) !== JSON.stringify(doc)) set({ doc: now.doc, past: [...past.slice(-80), { doc }], future: [], selection: null, group: [], wiring: null });
    if (now.sketch && now.sketch.code !== code) set({ code: now.sketch.code });
  },

  restore: () => {
    let current: { id: string; step: number } | null = null;
    try {
      const k = JSON.parse(localStorage.getItem(LESSON_KEY) ?? "null") as { done?: Record<string, number[]>; current?: { id: string; step: number } | null } | null;
      set({ lessonDone: k?.done ?? {} });
      if (k?.current && lessonById(k.current.id)) current = k.current;
    } catch {
      /* ignore damaged saved data */
    }
    const list = shelf.list();
    const id = [shelf.current, ...list.map((p) => p.id)].find((x) => x && list.some((p) => p.id === x) && shelf.read(x));
    if (id) {
      get().openProject(id);
      set({ dockOpen: false });
      return;
    }
    // First visit, or the first since there was only one bench.
    const old = shelf.old();
    if (old) {
      const k = old.sketch;
      lay(old.doc, k?.code ?? DEFAULT_CODE, k?.hex && k.builtCode !== null ? { hex: k.hex, builtCode: k.builtCode, build: k.build } : null);
      set({ project: { ...blankMeta("My bench"), touched: true, lesson: current }, lesson: current, fitTick: get().fitTick + 1 });
    } else {
      set({ project: blankMeta(get().project.name) });
      sim.send({ t: "doc", doc: get().doc });
    }
    shelf.current = get().project.id;
    saveDoc(false);
    saveSketch();
    get().evaluateLesson();
  },

  applyFrame: ({ snapshot, serial, speed }) => {
    const st = get();
    const prev = st.snapshot?.time ?? 0;
    const dt = snapshot.time > prev ? Math.min(0.1, snapshot.time - prev) : 0;
    const flow = { ...st.flow };
    for (const [id, amps] of Object.entries(snapshot.wires)) {
      const mag = Math.abs(amps);
      if (mag < 1e-6) continue;
      const rate = 10 + 80 * Math.sqrt(Math.min(1, mag / 0.1));
      flow[id] = ((flow[id] ?? 0) + Math.sign(amps) * rate * dt) % 900;
    }
    let trace = st.trace;
    if (st.lesson) {
      const keep = challengeById(st.lesson.id) ? TRACE_FRAMES : undefined;
      trace = addFrame(st.trace, frameOf(snapshot, st.doc, st.pressed.size > 0, st.serial + serial), prev, keep);
    }
    set({
      snapshot, flow, speed, trace,
      ...(serial ? { serial: (st.serial + serial).slice(-SERIAL_LIMIT), serialTimes: stampLines(st.serial, st.serialTimes, serial, snapshot.time, SERIAL_LIMIT) } : {}),
    });
    // A last frame can arrive just after Pause: show it, but do not start the tone again.
    // In slow motion there is no tone: at its true pitch it would tell the ear a lie about time.
    buzz(st.running && st.pace === 1 && st.sound && Object.values(snapshot.parts).some((p) => p.sounding));
  },

  sendSerial: (text) => sim.send({ t: "serialIn", text }),
  clearSerial: () => set({ serial: "" }),

  say: (text) => set({ toast: { text, key: Date.now() } }),

  commit: (doc, code) => {
    const { doc: prev, code: prevCode, past } = get();
    const both = code !== undefined && code !== prevCode;
    if (code !== undefined) lay(doc, code);
    set({ doc, past: [...past.slice(-80), both ? { doc: prev, code: prevCode } : { doc: prev }], future: [] });
    saveDoc();
    if (code !== undefined) saveSketch();
  },

  undo: () => {
    const { past, future, doc, code } = get();
    const step = past.at(-1);
    if (!step) return;
    if (step.code !== undefined) lay(step.doc, step.code);
    set({
      doc: step.doc, past: past.slice(0, -1), future: [step.code !== undefined ? { doc, code } : { doc }, ...future],
      selection: null, group: [], wiring: null,
    });
    saveDoc();
    if (step.code !== undefined) saveSketch();
  },

  redo: () => {
    const { past, future, doc, code } = get();
    const step = future[0];
    if (!step) return;
    if (step.code !== undefined) lay(step.doc, step.code);
    set({
      doc: step.doc, past: [...past, step.code !== undefined ? { doc, code } : { doc }], future: future.slice(1),
      selection: null, group: [], wiring: null,
    });
    saveDoc();
    if (step.code !== undefined) saveSketch();
  },

  select: (selection) => set({ selection, group: [] }),

  toggleSelected: (id) => {
    const cur = selectedParts(get());
    get().selectParts(cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]);
  },

  selectParts: (ids) => set({ selection: ids.length ? { kind: "part", id: ids[ids.length - 1] } : null, group: ids.length > 1 ? ids : [], wiring: null }),

  copySelected: () => {
    const ids = selectedParts(get());
    if (!ids.length) return false;
    clipboard = copyParts(get().doc, ids);
    return true;
  },

  paste: () => {
    if (!clipboard) return;
    const { doc } = get();
    let clip = clipboard;
    if (doc.parts.some((p) => p.type === "uno") && clip.parts.some((p) => p.type === "uno")) {
      const unos = clip.parts.filter((p) => p.type === "uno").map((p) => p.id);
      clip = removeParts(clip, unos);
      get().say("A bench has room for one Arduino, so the copy leaves it out.");
    }
    if (!clip.parts.length) return;
    if (doc.parts.length + clip.parts.length > LIMITS.parts || doc.wires.length + clip.wires.length > LIMITS.wires) return get().say("This bench is full.");
    const next = pasteClip(doc, clip, newId);
    if (!next) return get().say("There is no free spot for a copy. Make some room first.");
    get().commit(next.doc);
    get().selectParts(next.ids);
  },

  duplicateSelected: () => {
    const before = clipboard;
    if (get().copySelected()) get().paste();
    clipboard = before;
  },

  addPart: (type, x, y) => {
    const { doc } = get();
    if (type === "uno" && doc.parts.some((p) => p.type === "uno")) {
      get().say("A bench has room for one Arduino. Start a new project for a second one.");
      return null;
    }
    const part: Part = { id: newId("p"), type, x: Math.round(x), y: Math.round(y), rot: 0, props: { ...CATALOG[type].defaults } };
    if (collides(doc, part)) {
      get().say("Those holes are already taken. Try a free spot.");
      return null;
    }
    get().commit({ ...doc, parts: [...doc.parts, part] });
    set({ selection: { kind: "part", id: part.id }, group: [] });
    return part.id;
  },

  movePart: (id, x, y, from) => {
    const part = from.parts.find((p) => p.id === id);
    if (!part) return false;
    const dx = Math.round(x) - part.x;
    const dy = Math.round(y) - part.y;
    if (!dx && !dy) {
      set({ doc: from });
      return true;
    }
    const next = moveParts(from, get().group.includes(id) ? get().group : [id], dx, dy);
    if (!next) return false;
    set({ doc: from });
    get().commit(next);
    return true;
  },

  nudge: (dx, dy) => {
    const ids = selectedParts(get());
    if (!ids.length) return;
    const next = moveParts(get().doc, ids, dx, dy);
    if (next) get().commit(next);
    else get().say("Those holes are already taken.");
  },

  rotateSelected: () => {
    const { selection, doc } = get();
    if (selection?.kind !== "part") return;
    if (selectedParts(get()).length > 1) return get().say("Turn parts one at a time.");
    const part = doc.parts.find((p) => p.id === selection.id);
    if (!part || part.type === "breadboard") return;
    const rotated = { ...part, rot: ((part.rot + 1) % 4) as Rot };
    const next = { ...doc, parts: doc.parts.map((p) => (p.id === part.id ? rotated : p)) };
    if (collides(next, rotated)) {
      get().say("No room to turn it here. Move it first.");
      return;
    }
    get().commit(next);
  },

  deleteSelected: () => {
    const { selection, doc } = get();
    if (!selection) return;
    if (selection.kind === "wire") {
      get().commit({ ...doc, wires: doc.wires.filter((w) => w.id !== selection.id) });
    } else get().commit(removeParts(doc, selectedParts(get())));
    set({ selection: null, group: [] });
  },

  setProp: (id, key, value, record = true) => {
    const { doc } = get();
    const next = { ...doc, parts: doc.parts.map((p) => (p.id === id ? { ...p, props: { ...p.props, [key]: value } } : p)) };
    if (record) get().commit(next);
    else {
      set({ doc: next });
      saveDoc();
    }
  },

  setWireColor: (id, color) => {
    const { doc } = get();
    get().commit({ ...doc, wires: doc.wires.map((w) => (w.id === id ? { ...w, color } : w)) });
  },

  pinClicked: (ref) => {
    const { wiring, doc } = get();
    if (!wiring) {
      const start = resolveEnd(doc, ref);
      if (!start) return get().say("Every hole in that row is full.");
      set({ wiring: start, selection: null });
      return;
    }
    // Reserve the first end so the second cannot resolve onto the same hole.
    const probe: Doc = { ...doc, wires: [...doc.wires, { id: "__probe", a: wiring, b: wiring, color: "" }] };
    const end = resolveEnd(probe, ref);
    if (!end) return get().say("Every hole in that row is full.");
    if (end.part === wiring.part && end.pin === wiring.pin) {
      set({ wiring: null });
      return;
    }
    const color = pickColor(doc, wiring, end);
    const id = newId("w");
    get().commit({ ...doc, wires: [...doc.wires, { id, a: wiring, b: end, color }] });
    set({ wiring: null, selection: { kind: "wire", id } });
  },

  cancelWire: () => set({ wiring: null }),

  setPressed: (id, down) => {
    const pressed = new Set(get().pressed);
    if (down) pressed.add(id);
    else pressed.delete(id);
    set({ pressed });
  },

  setRunning: (running) => {
    sim.send({ t: "run", on: running });
    set({ running });
    if (!running) buzz(false);
  },

  setPace: (pace) => {
    sim.send({ t: "pace", pace });
    set({ pace });
    if (pace !== 1) buzz(false);
  },

  stepOnce: () => {
    if (!get().running) sim.send({ t: "step", seconds: 0.001 });
  },

  resetSim: () => {
    get().setRunning(false);
    sim.reset();
    set({ snapshot: null, flow: {}, serial: "" });
  },

  replacePart: (id) => sim.send({ t: "replace", id }),
  };
});

/** Red for anything touching +, black for −, otherwise rotate through the rest. */
function pickColor(doc: Doc, a: PinRef, b: PinRef): string {
  const kind = (ref: PinRef): "pos" | "neg" | null => {
    const part = doc.parts.find((p) => p.id === ref.part);
    if (!part) return null;
    if (part.type === "breadboard") {
      const hole = HOLES.find((h) => h.id === ref.pin);
      if (hole?.strip.endsWith("p")) return "pos";
      if (hole?.strip.endsWith("n")) return "neg";
      return null;
    }
    if (ref.pin === "pos") return "pos";
    if (ref.pin === "neg" || ref.pin === "com") return "neg";
    return null;
  };
  const ka = kind(a);
  const kb = kind(b);
  if (ka === "pos" || kb === "pos") return WIRE_COLORS[0];
  if (ka === "neg" || kb === "neg") return WIRE_COLORS[1];
  return WIRE_COLORS[2 + (doc.wires.length % 5)];
}
