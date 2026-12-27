"use client";

import { useEffect } from "react";
import { setTheme, useTheme, useThemeChoice, watchTheme, type ThemeChoice } from "@/theme";

/** Keeps the page in step with the device's setting and with other tabs. */
export function ThemeSync() {
  useEffect(() => watchTheme(), []);
  return null;
}

const CHOICES: [ThemeChoice, string][] = [["light", "Light"], ["dark", "Dark"], ["system", "Match device"]];

export function ThemePicker() {
  const choice = useThemeChoice();
  return (
    <fieldset className="theme-picker">
      <legend>Appearance</legend>
      {CHOICES.map(([value, label]) => (
        <label key={value}>
          <input type="radio" name="theme" checked={choice === value} onChange={() => setTheme(value)} />
          <span>{label}</span>
        </label>
      ))}
    </fieldset>
  );
}

/** One press in the top bar; hidden where there is no room, as the picker is in the inspector too. */
export function ThemeButton() {
  const next = useTheme() === "dark" ? "light" : "dark";
  const label = `Switch to ${next} colours`;
  return (
    <button type="button" className="btn is-ghost theme-btn" onClick={() => setTheme(next)} aria-label={label} title={label}>
      <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden>
        <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeWidth="1.6" />
        <path d="M8 2a6 6 0 0 1 0 12z" fill="currentColor" />
      </svg>
    </button>
  );
}
