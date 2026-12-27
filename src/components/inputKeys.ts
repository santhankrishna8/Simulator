import type { Part } from "@/sim/model";
import { useStore } from "@/store";

/** Joystick keys now held down, by part. */
const tilting = new Map<string, Set<string>>();

function tilt(id: string) {
  const keys = tilting.get(id);
  const { doc, setProp } = useStore.getState();
  if (!doc.parts.some((p) => p.id === id)) return;
  const on = (k: string) => (keys?.has(k) ? 100 : 0);
  setProp(id, "x", on("d") - on("a"), false);
  setProp(id, "y", on("s") - on("w"), false);
}

/** Work a selected part from the keyboard: Space pushes it (or walks past a motion sensor), and A and D turn a knob, and W A S D tilt a joystick. Returns whether the key did anything. */
export function inputKey(part: Part, key: string, down: boolean): boolean {
  const k = key.toLowerCase();
  const { setPressed } = useStore.getState();
  if (part.type === "joystick") {
    if (k === " ") setPressed(part.id, down);
    else if ("wasd".includes(k)) {
      if (down && !tilting.get(part.id)?.has(k)) {
        tilting.set(part.id, (tilting.get(part.id) ?? new Set()).add(k));
        tilt(part.id);
      }
    } else return false;
    return true;
  }
  if (part.type === "rotary") {
    if (k === " ") setPressed(part.id, down);
    else if (k === "a" || k === "d") {
      if (down) turnKnob(part.id, k === "d" ? 1 : -1);
    } else return false;
    return true;
  }
  if (part.type === "pir" && k === " ") {
    setPressed(part.id, down);
    return true;
  }
  return false;
}

/** Turn a rotary encoder by whole clicks; positive is clockwise. */
export function turnKnob(id: string, clicks: number) {
  const { doc, setProp } = useStore.getState();
  const part = doc.parts.find((p) => p.id === id);
  if (part && clicks) setProp(id, "turns", Number(part.props.turns ?? 0) + clicks, false);
}

/** A key came up: any stick it was holding springs back, even if another part is selected by now. */
export function releaseKey(key: string) {
  tilting.forEach((keys, id) => {
    if (!keys.delete(key.toLowerCase())) return;
    if (!keys.size) tilting.delete(id);
    tilt(id);
  });
}

/** The bench lost the keyboard, so no key-up will come. */
export function releaseKeys() {
  const ids = [...tilting.keys()];
  tilting.clear();
  ids.forEach(tilt);
}
