/* global BUILD */
/**
 * The service worker: keeps one complete copy of the app, so a bench opens without a network.
 * Served by src/app/sw.js/route.ts, which puts BUILD ({ version, pages, files }) in front of it.
 *
 * How versions stay apart:
 * - Each build has a cache of its own, filled in one go. If any file is missing, or a page asks for
 *   a file this build does not have (a deployment is half done), the install fails and the copy
 *   people already have stays in charge.
 * - Pages come from the network first, so being online always means the newest version. Without
 *   one, the page and its scripts come from the same cache.
 * - Scripts have a hash of their content in their name, so any cache may answer for them. A few
 *   older builds are kept for tabs still open on them, whose scripts the server may have deleted.
 * - Nothing is ever added to a cache after the install, and /api/ is not touched at all.
 */
const PREFIX = "simulator-app-";
const CACHE = PREFIX + BUILD.version;
const OLDER_KEPT = 2;
const PAGE_WAIT_MS = 4000;
const STATIC = "/_next/static/";

async function get(path, init) {
  const res = await fetch(path, init);
  if (!res.ok || res.redirected) throw new Error(`${path}: ${res.status}`);
  return res;
}

async function install() {
  const cache = await caches.open(CACHE);
  try {
    await Promise.all(BUILD.pages.map(async (path) => {
      const res = await get(path, { cache: "reload" });
      const html = await res.clone().text();
      for (const [file] of html.matchAll(/\/_next\/static\/[\w./~-]+\.(?:js|css)/g)) {
        if (!BUILD.files.includes(file)) throw new Error(`${path} is from another build`);
      }
      await cache.put(path, res);
    }));
    await Promise.all(BUILD.files.map(async (path) => {
      // Most files are the same from one build to the next: no need to fetch those again.
      const have = path.startsWith(STATIC) && (await caches.match(path));
      await cache.put(path, have || (await get(path, path.startsWith(STATIC) ? {} : { cache: "reload" })));
    }));
  } catch (e) {
    await caches.delete(CACHE);
    throw e;
  }
  await self.skipWaiting();
}

async function activate() {
  const older = (await caches.keys()).filter((k) => k.startsWith(PREFIX) && k !== CACHE);
  await Promise.all(older.slice(0, Math.max(0, older.length - OLDER_KEPT)).map((k) => caches.delete(k)));
  await self.clients.claim();
}

const own = async (path) => (await caches.open(CACHE)).match(path);

async function page(request, path) {
  const network = fetch(request);
  try {
    const res = await Promise.race([network, new Promise((done) => setTimeout(done, PAGE_WAIT_MS))]);
    // Nothing yet, or a server in trouble: the saved copy is better than a blank page.
    if (!res || res.status >= 500) return (await own(path)) || res || (await network);
    return res;
  } catch (e) {
    const saved = await own(path);
    if (saved) return saved;
    throw e;
  }
}

async function file(request, path) {
  if (path.startsWith(STATIC)) {
    const saved = await caches.match(path);
    // The simulation's worker reads its settings from the #hash of its address. A saved response
    // brings its own address, without the hash; a new one has none, so the requested one is used.
    if (saved && request.destination === "worker") return new Response(saved.body, { headers: saved.headers });
    return saved || fetch(request);
  }
  return fetch(request).catch(async (e) => {
    const saved = await own(path);
    if (saved) return saved;
    throw e;
  });
}

self.addEventListener("install", (event) => event.waitUntil(install()));
self.addEventListener("activate", (event) => event.waitUntil(activate()));

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
  if (request.mode === "navigate") {
    if (BUILD.pages.includes(url.pathname)) event.respondWith(page(request, url.pathname));
  } else if (url.pathname.startsWith(STATIC) || BUILD.files.includes(url.pathname)) event.respondWith(file(request, url.pathname));
});

// A tab asks whether the scripts it runs are from this build.
self.addEventListener("message", (event) => {
  if (event.data?.t === "current?") event.ports[0].postMessage(event.data.scripts.every((s) => BUILD.files.includes(s)));
});
