/** Projects when the browser is full, or open in two tabs at once. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EXAMPLES } from "./sim/examples";

vi.mock("./audio", () => ({ buzz: () => {} }));
vi.mock("./sim/client", () => ({ sim: { send: () => {}, reset: () => {} } }));

let data: Map<string, string>;
let quota: number;
const size = () => [...data].reduce((n, [k, v]) => n + k.length + v.length, 0);
/** A tab: its own copy of the app, on the same storage. It hears of the others' writes only when told. */
async function tab() {
  vi.resetModules();
  const { useStore } = await import("./store");
  useStore.getState().restore();
  return useStore.getState;
}
const ex = (id: string) => EXAMPLES.find((e) => e.id === id)!;

beforeEach(() => {
  data = new Map();
  quota = Infinity;
  vi.stubGlobal("window", {});
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (size() - (data.get(k)?.length ?? -k.length) + v.length > quota) throw new Error("QuotaExceededError");
      data.set(k, v);
    },
    removeItem: (k: string) => void data.delete(k),
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("two tabs", () => {
  it("does not reuse a project that another tab has worked on", async () => {
    const a = await tab(), b = await tab();
    expect(a().project.id).toBe(b().project.id);
    b().setCode("// precious");
    a().loadExample(ex("fade"));
    const again = await tab();
    again().openProject(b().project.id);
    expect(again().code).toBe("// precious");
  });

  it("takes over what another tab saved to the same project, so neither overwrites the other", async () => {
    const a = await tab(), b = await tab();
    const n = a().doc.parts.length, id = a().project.id;
    b().addPart("led", 90, 40);
    b().setCode("// from b");
    b().renameProject(id, "Shared");
    for (const k of data.keys()) a().savedElsewhere(k);
    a().addPart("motor", 90, 60);
    const again = await tab();
    expect(again().doc.parts.map((p) => p.type).slice(n)).toEqual(["led", "motor"]);
    expect(again().code).toBe("// from b");
    expect(again().project.name).toBe("Shared");
    a().undo();
    a().undo();
    expect(a().doc.parts).toHaveLength(n); // taking it over can be undone too
  });

  it("keeps a project whole when it was deleted in another tab but is still being typed in", async () => {
    const a = await tab();
    a().setCode("// one");
    const b = await tab();
    b().deleteProject(a().project.id);
    a().setCode("// two");
    const again = await tab();
    again().openProject(a().project.id);
    expect(again().code).toBe("// two");
  });

  it("adds lesson progress to another tab's", async () => {
    const a = await tab(), b = await tab();
    for (const [t, id] of [[a, "blink"], [b, "first-circuit"]] as const) {
      t().startLesson(id);
      t().set({ stepComplete: true, stepResult: null });
      t().evaluateLesson();
    }
    expect(Object.keys((await tab())().lessonDone).sort()).toEqual(["blink", "first-circuit"]);
  });
});

describe("a browser that is full", () => {
  it("does not claim to have saved work that it could not, and asks before leaving it", async () => {
    const s = await tab();
    const id = s().project.id;
    s().setCode("// small");
    quota = size() + 50;
    s().setCode("// large".padEnd(5000, "x"));
    expect(s().toast?.text).toMatch(/not saving/);
    s().loadExample(ex("fade"));
    expect(s().project.id).toBe(id);
    expect(s().code).toHaveLength(5000);
    expect(s().toast?.text).toMatch(/could not be saved/);
    s().loadExample(ex("fade")); // said twice: they mean it
    expect(s().project.id).not.toBe(id);
    expect(s().toast?.text ?? "").not.toMatch(/saved in Projects/);
  });

  it("goes on as normal once there is room again", async () => {
    const s = await tab();
    quota = size() + 50;
    s().setCode("// large".padEnd(5000, "x"));
    quota = Infinity;
    const id = s().project.id;
    s().loadExample(ex("fade"));
    expect(s().toast?.text).toMatch(/saved in Projects/);
    s().openProject(id);
    expect(s().code).toHaveLength(5000);
  });

  it("still warns when it is a new project that does not fit", async () => {
    const s = await tab();
    s().setCode("// x");
    quota = size() + 100;
    s().loadExample(ex("fade"));
    expect(s().toast?.text).toMatch(/not saving/);
  });
});

describe("the list", () => {
  it("puts the project last typed in first", async () => {
    const now = vi.spyOn(Date, "now");
    now.mockReturnValue(1000);
    const s = await tab();
    const first = s().project.id;
    s().setCode("// a");
    now.mockReturnValue(2000);
    s().loadExample(ex("fade"));
    s().setCode("// b");
    now.mockReturnValue(3000);
    s().openProject(first);
    s().setCode("// a2");
    s().openProjects(true);
    expect(s().projects[0].id).toBe(first);
    now.mockRestore();
  });

  it("skips a damaged project when the open one is deleted", async () => {
    const s = await tab();
    s().setCode("// a");
    const good = s().project.id;
    for (const id of ["fade", "blink"]) { s().loadExample(ex(id)); s().setCode(`// ${id}`); }
    const open = s().project.id;
    s().openProjects(true);
    const damaged = s().projects.find((p) => p.id !== good && p.id !== open)!.id;
    data.set(`simulator.project.${damaged}.doc`, "{");
    s().deleteProject(open);
    expect(s().project.id).toBe(good);
    expect(s().code).toBe("// a");
  });
});
