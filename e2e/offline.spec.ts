import http from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test as base, type Page } from "@playwright/test";
import { loadExample, run, typeSketch } from "./bench";

/**
 * A server in front of the built app that can go away, or turn into the next deployment. The
 * next one has every script under a new name and has deleted the old ones, the way a host does.
 */
class Site {
  mode: "first" | "second" | "broken" | "down" = "first";
  /** Requests that got as far as the server. */
  seen: string[] = [];
  url = "";
  private server: http.Server;

  constructor(private origin: string) {
    this.server = http.createServer((req, res) => void this.answer(req, res).catch(() => res.destroy()));
  }
  async start() {
    await new Promise<void>((done) => this.server.listen(0, "127.0.0.1", done));
    this.url = `http://localhost:${(this.server.address() as AddressInfo).port}`;
  }
  stop() {
    this.server.closeAllConnections();
    this.server.close();
  }

  private async answer(req: http.IncomingMessage, res: http.ServerResponse) {
    if (this.mode === "down") return void req.socket.destroy();
    const path = req.url!;
    this.seen.push(path);
    const next = this.mode !== "first";
    const script = path.startsWith("/_next/static/chunks/");
    // "broken" is a deployment that is only half there.
    if (script && (next !== path.includes("__v2.") || (this.mode === "broken" && path.includes("worker")))) {
      res.writeHead(404).end();
      return;
    }
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const headers = Object.fromEntries(Object.entries(req.headers).filter(([k]) => !["host", "connection", "accept-encoding", "content-length"].includes(k))) as Record<string, string>;
    const up = await fetch(this.origin + path.replace("__v2.", "."), { method: req.method, headers, body: chunks.length ? Buffer.concat(chunks) : undefined, redirect: "manual" });
    let body: Buffer | string = Buffer.from(await up.arrayBuffer());
    const type = up.headers.get("content-type") ?? "";
    if (next && /html|javascript|css|x-component/.test(type)) {
      body = body.toString("utf8").replace(/(static\/chunks\/[\w.~-]+?)\.(js|css)\b/g, "$1__v2.$2").replace(/"version":"/, '"version":"2');
    }
    const out: Record<string, string> = { "content-type": type };
    const cache = up.headers.get("cache-control");
    if (cache) out["cache-control"] = cache;
    res.writeHead(up.status, out).end(body);
  }
}

const test = base.extend<{ site: Site; bench: Page }>({
  site: async ({ baseURL }, provide) => {
    const site = new Site(baseURL!);
    await site.start();
    await provide(site);
    site.stop();
  },
  bench: async ({ page, site }, provide) => {
    await page.addInitScript(() => localStorage.setItem("simulator.welcomed.v1", "1"));
    await page.goto(site.url);
    await ready(page);
    await provide(page);
  },
});

/** The copy for offline use is complete and in charge. */
const ready = (page: Page) => page.waitForFunction(() => navigator.serviceWorker.controller?.state === "activated");
const chunks = (page: Page) => page.evaluate(() => [...document.scripts].map((s) => s.src).filter((s) => s.includes("/_next/static/chunks/")));
const cached = (page: Page) => page.evaluate(async () => {
  const out: Record<string, string[]> = {};
  for (const k of await caches.keys()) out[k] = (await (await caches.open(k)).keys()).map((r) => new URL(r.url).pathname);
  return out;
});
const time = (page: Page) => page.locator(".clock:visible").textContent();

for (const way of ["the network is off", "the site cannot be reached"] as const) {
  test(`a bench opens and runs an example when ${way}`, async ({ bench, site, context }) => {
    if (way === "the network is off") await context.setOffline(true);
    site.mode = "down";
    await bench.reload();
    await expect(bench.locator("[data-body]").first()).toBeVisible();
    // Never opened before: the editor, the bundled programs and the simulation all come from the copy.
    await loadExample(bench, "Serial plotter");
    await expect(bench.locator(".cm-content")).toContainText("setup");
    await expect(bench.locator(".offline-note")).toHaveCount(0);
    await run(bench);
    await expect.poll(() => time(bench)).not.toContain("00:00.0");
    await bench.getByRole("tab", { name: "Serial monitor" }).click();
    await expect(bench.locator(".serial-log")).toContainText(/\d/);
    await bench.goto(`${site.url}/start`);
    await expect(bench.getByRole("heading", { level: 1 })).toBeVisible();
    await bench.getByRole("link", { name: "Open the bench" }).first().click();
    await expect(bench.locator(".topbar")).toBeVisible();
  });
}

test("says calmly what needs a connection, and recovers", async ({ bench, site, context }) => {
  await loadExample(bench, "Blink");
  await context.setOffline(true);
  site.mode = "down";
  await bench.locator(".tutor-btn").click();
  await expect(bench.locator(".tutor-note")).toContainText("You are offline");
  await expect(bench.getByLabel("Your question")).toBeDisabled();
  await bench.getByRole("button", { name: "Close tutor" }).click();
  await typeSketch(bench, "void setup() {}\nvoid loop() { delay(123); }\n");
  await expect(bench.locator(".offline-note")).toContainText("needs a connection to compile");
  await run(bench);
  await expect(bench.locator(".problems")).toContainText("You are offline");
  await expect(bench.locator(".cm-content")).toContainText("delay(123)");
  site.mode = "first";
  await context.setOffline(false);
  await expect(bench.locator(".offline-note")).toHaveCount(0);
  await bench.locator(".tutor-btn").click();
  await expect(bench.locator(".tutor-note")).toContainText("not switched on"); // the server has been asked by now
});

test("the api is never kept", async ({ bench, site }) => {
  await loadExample(bench, "Blink");
  await bench.locator(".tutor-btn").click();
  await expect.poll(() => site.seen.filter((p) => p.startsWith("/api/tutor")).length).toBe(1);
  await expect(bench.locator(".tutor-note")).toBeVisible();
  const kept = Object.values(await cached(bench)).flat();
  expect(kept.length).toBeGreaterThan(20);
  expect(kept.filter((p) => p.startsWith("/api") || p === "/sw.js")).toEqual([]);
  const before = site.seen.length;
  await bench.evaluate(() => fetch("/api/tutor").then((r) => r.text()));
  expect(site.seen.slice(before)).toEqual(["/api/tutor"]);
});

test("a new version takes over whole, and an open tab keeps working until it is reloaded", async ({ bench, site }) => {
  expect((await chunks(bench)).some((s) => s.includes("__v2"))).toBe(false);
  site.mode = "second";
  await bench.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r!.update()));
  await expect(bench.locator(".update-note")).toContainText("new version");

  // The tab still runs the old scripts. The server has deleted the ones it has not loaded yet.
  const before = site.seen.length;
  await loadExample(bench, "Blink");
  await expect(bench.locator(".cm-content")).toContainText("setup");
  await run(bench);
  await expect.poll(() => time(bench)).not.toContain("00:00.0");
  expect(site.seen.slice(before).filter((p) => p.includes("/chunks/"))).toEqual([]);

  await bench.locator(".update-note").getByRole("button", { name: "Reload" }).click();
  await expect.poll(async () => (await chunks(bench).catch(() => [])).length).toBeGreaterThan(3);
  expect((await chunks(bench)).every((s) => s.includes("__v2"))).toBe(true);
  await expect(bench.locator(".project-btn")).toContainText("Blink");
  await expect(bench.locator(".update-note")).toHaveCount(0);

  site.mode = "down";
  await bench.reload();
  await expect(bench.locator("[data-body]").first()).toBeVisible();
  expect((await chunks(bench)).every((s) => s.includes("__v2"))).toBe(true);
});

test("reloading right after a deployment gets the new version, not the saved one", async ({ bench, site }) => {
  site.mode = "second";
  await bench.reload();
  await expect(bench.locator("[data-body]").first()).toBeVisible();
  expect((await chunks(bench)).every((s) => s.includes("__v2"))).toBe(true);
  await expect.poll(async () => Object.keys(await cached(bench)).length).toBe(2);
  await expect(bench.locator(".update-note")).toHaveCount(0); // already on it
});

test("a second visit runs from the saved scripts", async ({ bench, site }) => {
  const before = site.seen.length;
  await bench.reload();
  await loadExample(bench, "Blink");
  await run(bench);
  await expect.poll(() => time(bench)).not.toContain("00:00.0");
  expect(site.seen.slice(before).filter((p) => p.includes("/chunks/"))).toEqual([]);
});

test("a half-finished deployment never replaces a working copy", async ({ bench, site }) => {
  const good = await cached(bench);
  site.mode = "broken";
  const state = await bench.evaluate(async () => {
    const r = (await navigator.serviceWorker.getRegistration())!;
    await r.update().catch(() => {});
    const w = r.installing ?? r.waiting;
    if (w) await new Promise<void>((done) => (w.state === "redundant" ? done() : w.addEventListener("statechange", () => w.state === "redundant" && done())));
    return w?.state;
  });
  expect(state).toBe("redundant");
  expect(await cached(bench)).toEqual(good);
  site.mode = "down";
  await bench.reload();
  await loadExample(bench, "Blink");
  expect((await chunks(bench)).some((s) => s.includes("__v2"))).toBe(false);
});
