"use client";

import { useSyncExternalStore } from "react";

/** What the person chose. "system" follows the device, and is what everyone starts with. */
export type ThemeChoice = "light" | "dark" | "system";

export const THEME_KEY = "simulator.theme.v1";
export const THEME_COLORS = { light: "#f7f9fa", dark: "#12191d" };

const DARK = "(prefers-color-scheme: dark)";
const listeners = new Set<() => void>();
/** The choice for this visit, when the browser will not store it. */
let unsaved: ThemeChoice | null = null;

const parse = (v: string | null): ThemeChoice => (v === "light" || v === "dark" ? v : "system");

function choice(): ThemeChoice {
  if (unsaved) return unsaved;
  try {
    return parse(localStorage.getItem(THEME_KEY));
  } catch {
    return "system";
  }
}

const resolved = (): "light" | "dark" => {
  const c = choice();
  return c === "system" ? (window.matchMedia(DARK).matches ? "dark" : "light") : c;
};

/** Put the choice on the page. The script in the layout does the same before the first paint. */
function apply() {
  const theme = resolved();
  document.documentElement.dataset.theme = theme;
  for (const m of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) m.content = THEME_COLORS[theme];
  for (const l of listeners) l();
}

export function setTheme(next: ThemeChoice) {
  try {
    if (next === "system") localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, next);
    unsaved = null;
  } catch {
    unsaved = next;
  }
  apply();
}

/** Follow the device and the choices made in other tabs. Returns a function that stops. */
export function watchTheme(): () => void {
  const media = window.matchMedia(DARK);
  const onStorage = (e: StorageEvent) => (e.key === THEME_KEY || e.key === null) && apply();
  media.addEventListener("change", apply);
  window.addEventListener("storage", onStorage);
  apply();
  return () => {
    media.removeEventListener("change", apply);
    window.removeEventListener("storage", onStorage);
  };
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/** The person's choice; "system" until the page has hydrated. */
export const useThemeChoice = () => useSyncExternalStore(subscribe, choice, () => "system" as const);
/** What is on screen now. */
export const useTheme = () => useSyncExternalStore(subscribe, resolved, () => "light" as const);
