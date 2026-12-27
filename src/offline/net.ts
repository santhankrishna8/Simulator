"use client";

import { useSyncExternalStore } from "react";

/**
 * Whether the site can be reached. The browser only knows if there is a network at all, so a
 * request that fails outright counts too, until one gets through.
 */
let unreachable = false;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

export const isOffline = () => typeof navigator !== "undefined" && (!navigator.onLine || unreachable);

const PROBE_MS = 10_000;
/** While out of reach, look now and then. The service worker does not answer for this address. */
function probe() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    if (!unreachable) return;
    if (navigator.onLine) void reach("/robots.txt", { method: "HEAD", cache: "no-store" }).catch(() => {});
    else probe();
  }, PROBE_MS);
}

function mark(down: boolean) {
  if (down) probe();
  if (down === unreachable) return;
  unreachable = down;
  for (const l of listeners) l();
}

/** fetch() that also notes whether anything answered. */
export async function reach(input: string, init?: RequestInit): Promise<Response> {
  try {
    const res = await fetch(input, init);
    mark(false);
    return res;
  } catch (e) {
    if ((e as Error).name !== "AbortError") mark(true);
    throw e;
  }
}

const subscribe = (l: () => void) => {
  const online = () => {
    mark(false);
    l();
  };
  listeners.add(l);
  window.addEventListener("online", online);
  window.addEventListener("offline", l);
  return () => {
    listeners.delete(l);
    window.removeEventListener("online", online);
    window.removeEventListener("offline", l);
  };
};

export const useOffline = () => useSyncExternalStore(subscribe, isOffline, () => false);
