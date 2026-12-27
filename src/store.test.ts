import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EXAMPLES } from "./sim/examples";

const sent: { t: string; [k: string]: unknown }[] = [];
const buzz = vi.fn();
vi.mock("./audio", () => ({ buzz: (...a: unknown[]) => buzz(...a) }));
vi.mock("./sim/client", () => ({
  sim: { send: (m: { t: string }) => sent.push(m), reset: () => sent.push({ t: "reset" }), start: () => {}, stop: () => {} },
}));

let data: Map<string, string>;
/** A fresh page load, with whatever the "browser" has saved. */
async function open() {
  vi.resetModules();
  const { useStore, selectedParts } = await import("./store");
  useStore.getState().restore();
  return { get: useStore.getState, selectedParts };
}
const settle = () => new Promise((r) => setTimeout(r, 30));
const ex = (id: string) => EXAMPLES.find((e) => e.id === id)!;

beforeEach(() => {
  data = new Map();
  sent.length = 0;
  buzz.mockClear();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k),
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("projects", () => {
  it("brings over the bench saved before there were projects, and leaves the old copy", async () => {
    const old = JSON.stringify(ex("blink").doc);
    data.set("simulator.doc.v1", old);
    data.set("simulator.sketch.v1", JSON.stringify({ code: "// mine", builtCode: null, hex: null }));
    const s = await open();
    expect(s.get().project.name).toBe("My bench");
    expect(s.get().code).toBe("// mine");
    expect(data.get("simulator.doc.v1")).toBe(old);
    s.get().setCode("// changed");
    const again = await open();
    expect(again.get().code).toBe("// changed");
  });

  it("opening an example keeps the changed bench and sketch in Projects", async () => {
    const s = await open();
    const first = s.get().project.id;
    s.get().setCode("// precious");
    s.get().loadExample(ex("fade"));
    expect(s.get().project.name).toBe("Fade with PWM");
    expect(s.get().toast?.text).toContain("saved in Projects");
    s.get().openProject(first);
    expect(s.get().code).toBe("// precious");
    const again = await open();
    expect(again.get().project.id).toBe(first);
  });

  it("does not fill the list with things that were only looked at", async () => {
    const s = await open();
    s.get().loadExample(ex("fade"));
    s.get().loadExample(ex("blink"));
    s.get().loadExample(ex("fade"));
    s.get().openProjects(true);
    expect(s.get().projects.map((p) => p.name)).toEqual(["Fade with PWM"]);
  });

  it("renames, duplicates and deletes", async () => {
    const s = await open();
    const id = s.get().project.id;
    s.get().renameProject(id, "  Robot arm ");
    s.get().duplicateProject(id);
    expect(s.get().projects.map((p) => p.name).sort()).toEqual(["Robot arm", "Robot arm copy"]);
    s.get().deleteProject(id);
    expect(s.get().project.name).toBe("Robot arm copy");
    s.get().deleteProject(s.get().project.id);
    expect(s.get().projects).toHaveLength(1); // there is always one bench
    expect(s.get().projects[0].name).toBe("Untitled");
    expect([...data.keys()].filter((k) => k.endsWith(".doc"))).toHaveLength(1);
  });

  it("keeps a lesson's sketch across a reload, and returns to a lesson left half way", async () => {
    const s = await open();
    s.get().setCode("// mine");
    s.get().startLesson("blink");
    s.get().setCode("// lesson work");
    s.get().lessonGo(1);
    const again = await open();
    expect(again.get().lesson).toEqual({ id: "blink", step: 1 });
    expect(again.get().code).toBe("// lesson work");
    again.get().loadExample(ex("fade"));
    expect(again.get().lesson).toBeNull();
    again.get().startLesson("blink", 1);
    expect(again.get().code).toBe("// lesson work");
  });

  it("survives damaged and missing storage", async () => {
    data.set("simulator.projects.v1", "{oops");
    data.set("simulator.doc.v1", "nope");
    expect((await open()).get().doc.parts.length).toBeGreaterThan(0);
    vi.stubGlobal("localStorage", { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); }, removeItem: () => {} });
    const s = await open();
    s.get().setCode("// still works");
    expect(s.get().code).toBe("// still works");
  });
});

describe("sketch and history", () => {
  it("undoes and redoes Show me together with the sketch", async () => {
    const s = await open();
    s.get().startLesson("blink");
    s.get().setCode("// my attempt");
    const doc = s.get().doc;
    s.get().lessonShowMe();
    const shown = s.get().code;
    s.get().undo();
    expect(s.get().doc).toEqual(doc);
    expect(s.get().code).toBe("// my attempt");
    s.get().redo();
    expect(s.get().code).toBe(shown);
  });

  it("saves what is typed while a sketch compiles, and marks it as not uploaded", async () => {
    let answer!: (r: Response) => void;
    vi.stubGlobal("fetch", () => new Promise<Response>((r) => (answer = r)));
    const s = await open();
    s.get().loadExample(ex("blink"));
    await settle();
    s.get().setCode("void setup(){} void loop(){}");
    const up = s.get().upload();
    await settle();
    s.get().setCode("// typed meanwhile");
    answer(Response.json({ ok: true, hex: ":00000001FF", diagnostics: [], flash: 1, ram: 1 }));
    await up;
    const again = await open();
    expect(again.get().code).toBe("// typed meanwhile");
    expect(again.get().builtCode).toBe("void setup(){} void loop(){}");
  });

  it("drops a compile that finishes after another project was opened", async () => {
    let answer!: (r: Response) => void;
    vi.stubGlobal("fetch", () => new Promise<Response>((r) => (answer = r)));
    const s = await open();
    s.get().loadExample(ex("blink"));
    await settle();
    s.get().setCode("// a");
    const up = s.get().upload();
    await settle();
    s.get().loadExample(ex("fade"));
    await settle();
    const hex = s.get().hex;
    answer(Response.json({ ok: true, hex: ":00000001FF", diagnostics: [], flash: 1, ram: 1 }));
    await up;
    expect(s.get().hex).toBe(hex);
    expect(s.get().build.status).toBe("ok");
    expect(s.get().running).toBe(false);
  });
});

describe("buzzer, boards and groups", () => {
  it("falls silent on pause, and a late frame does not start it again", async () => {
    const s = await open();
    const frame = { snapshot: { time: 0, parts: { b: { v: 5, i: 0.02, p: 0, sounding: true } }, warnings: [], wires: {} }, serial: "" } as never;
    s.get().setRunning(true);
    s.get().applyFrame(frame);
    expect(buzz).toHaveBeenLastCalledWith(true);
    s.get().setRunning(false);
    expect(buzz).toHaveBeenLastCalledWith(false);
    s.get().applyFrame(frame);
    expect(buzz).toHaveBeenLastCalledWith(false);
  });

  it("is silent in slow motion and when stepping, and steps only while paused", async () => {
    const s = await open();
    const frame = { snapshot: { time: 0, parts: { b: { v: 5, i: 0.02, p: 0, sounding: true } }, warnings: [], wires: {} }, serial: "" } as never;
    s.get().stepOnce();
    expect(sent.at(-1)).toEqual({ t: "step", seconds: 0.001 });
    s.get().applyFrame(frame);
    expect(buzz).toHaveBeenLastCalledWith(false);
    s.get().setRunning(true);
    const before = sent.length;
    s.get().stepOnce();
    expect(sent).toHaveLength(before);
    s.get().applyFrame(frame);
    expect(buzz).toHaveBeenLastCalledWith(true);
    s.get().setPace(0.1);
    expect(sent.at(-1)).toEqual({ t: "pace", pace: 0.1 });
    expect(buzz).toHaveBeenLastCalledWith(false);
    s.get().applyFrame(frame);
    expect(buzz).toHaveBeenLastCalledWith(false);
  });

  it("allows one Arduino, also when pasting", async () => {
    const s = await open();
    s.get().loadExample(ex("blink"));
    expect(s.get().addPart("uno", 200, 0)).toBeNull();
    s.get().selectParts(["uno"]);
    s.get().duplicateSelected();
    expect(s.get().doc.parts.filter((p) => p.type === "uno")).toHaveLength(1);
  });

  it("nudges, duplicates and deletes a group, each as one undo step", async () => {
    const s = await open();
    s.get().loadExample(ex("blink"));
    const start = s.get().doc;
    s.get().selectParts(["r1", "led1"]);
    s.get().nudge(1, 0);
    expect(s.get().doc.parts.find((p) => p.id === "led1")!.x).toBe(start.parts.find((p) => p.id === "led1")!.x + 1);
    s.get().duplicateSelected();
    expect(s.selectedParts(s.get())).toHaveLength(2);
    expect(s.get().doc.parts).toHaveLength(start.parts.length + 2);
    s.get().deleteSelected();
    expect(s.get().doc.parts).toHaveLength(start.parts.length);
    s.get().undo();
    s.get().undo();
    s.get().undo();
    expect(s.get().doc).toEqual(start);
  });
});
