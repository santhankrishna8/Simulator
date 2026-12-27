"use client";

import { useEffect, useState } from "react";

const CHECK_MS = 60 * 60 * 1000;

/** Does the worker in charge hold the same build as this page? */
function isCurrent(worker: ServiceWorker): Promise<boolean> {
  const scripts = [...document.scripts].map((s) => s.src && new URL(s.src)).filter((u) => u && u.pathname.startsWith("/_next/static/")).map((u) => (u as URL).pathname);
  return new Promise((done) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = (e) => done(e.data === true);
    worker.postMessage({ t: "current?", scripts }, [channel.port2]);
  });
}

/** Installs the service worker, and says when a newer version is ready. Reloading is up to the person. */
export default function AppUpdates() {
  const [stale, setStale] = useState(false);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    const sw = navigator.serviceWorker;
    let reg: ServiceWorkerRegistration | undefined;
    const look = () => void reg?.update().catch(() => {});
    const onShow = () => document.visibilityState === "visible" && look();
    const onChange = () => sw.controller && void isCurrent(sw.controller).then((ok) => setStale(!ok));
    const start = () => {
      sw.register("/sw.js", { updateViaCache: "none" }).then((r) => (reg = r)).catch(() => {});
    };
    // The app itself comes first; the copy for later can wait until it has loaded.
    if (document.readyState === "complete") start();
    else window.addEventListener("load", start, { once: true });
    sw.addEventListener("controllerchange", onChange);
    document.addEventListener("visibilitychange", onShow);
    const id = setInterval(look, CHECK_MS);
    return () => {
      window.removeEventListener("load", start);
      sw.removeEventListener("controllerchange", onChange);
      document.removeEventListener("visibilitychange", onShow);
      clearInterval(id);
    };
  }, []);

  if (!stale) return null;
  return (
    <div className="update-note" role="status">
      <span>A new version is ready. Your work is saved.</span>
      <button type="button" className="btn is-primary" onClick={() => window.location.reload()}>Reload</button>
      <button type="button" className="btn is-ghost" onClick={() => setStale(false)}>Later</button>
    </div>
  );
}
