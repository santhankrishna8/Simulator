import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

/** Without a build to describe (as in `next dev`), a worker that clears up after itself. */
const NO_BUILD = `self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("simulator-app-")).map((k) => caches.delete(k)))).then(() => self.registration.unregister())));
`;

/**
 * The service worker, with the list of this build's files in front. It is prerendered during
 * `next build`, after the scripts have been written, so the list is complete and never changes
 * while a deployment is live.
 */
export function GET() {
  let body = NO_BUILD;
  try {
    const dist = path.join(/*turbopackIgnore: true*/ process.cwd(), ".next");
    const files = (process.env.NODE_ENV === "production" ? readdirSync(path.join(dist, "static"), { recursive: true, withFileTypes: true }) : [])
      .filter((f) => f.isFile() && /\.(js|css|woff2)$/.test(f.name))
      .map((f) => "/_next/" + path.relative(dist, path.join(f.parentPath, f.name)).split(path.sep).join("/"))
      .sort();
    if (files.length) {
      const version = createHash("sha256")
        .update([readFileSync(path.join(dist, "BUILD_ID"), "utf8"), process.env.VERCEL_DEPLOYMENT_ID ?? "", ...files].join("\n"))
        .digest("hex").slice(0, 16);
      const build = { version, pages: ["/", "/start"], files: [...files, "/favicon.ico", "/manifest.webmanifest"] };
      body = `const BUILD = ${JSON.stringify(build)};\n${readFileSync(path.join(/*turbopackIgnore: true*/ process.cwd(), "src/offline/worker.js"), "utf8")}`;
    }
  } catch {
    /* no build output here: the worker above */
  }
  return new Response(body, {
    headers: {
      "content-type": "application/javascript; charset=utf-8",
      // Browsers must always ask for the newest one.
      "cache-control": "no-cache, no-store, must-revalidate",
      "content-security-policy": "default-src 'self'; script-src 'self'",
    },
  });
}
