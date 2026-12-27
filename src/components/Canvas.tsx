"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CATALOG, HOLES, formatSI, type PartType } from "@/sim/catalog";
import { collides, findPin, holeMap, pinPos, refPos, type Doc, type Part, type PinRef } from "@/sim/model";
import { voltageAt } from "@/sim/engine";
import { partBox, withRiders } from "@/edit";
import { selectedParts, useStore } from "@/store";
import { bounds, wirePath } from "./geometry";
import { inputKey, releaseKey, releaseKeys } from "./inputKeys";
import { PartGraphic, U } from "./PartGraphics";

interface View {
  x: number;
  y: number;
  k: number;
}

const MIN_K = 0.35;
const MAX_K = 6;
/** Parts that Space holds down. */
const PUSHED = new Set<PartType>(["button", "joystick", "rotary", "pir"]);
const KEYPAD_KEYS = /^[0-9a-d*#]$/i;

/** What is at a grid point: a breadboard hole, or a part's own pin. */
function pinAtGrid(doc: Doc, x: number, y: number): PinRef | null {
  for (const p of doc.parts) {
    if (p.type === "breadboard") continue;
    const pin = CATALOG[p.type].pins.find((q) => pinPos(p, q).join() === `${x},${y}`);
    if (pin) return { part: p.id, pin: pin.id };
  }
  const hole = holeMap(doc).get(`${x},${y}`);
  return hole ? { part: hole.board.id, pin: hole.holeId } : null;
}

const partAtGrid = (doc: Doc, x: number, y: number): Part | undefined => {
  const at = (p: Part) => {
    const b = partBox(p);
    return x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1;
  };
  return doc.parts.find((p) => p.type !== "breadboard" && at(p)) ?? doc.parts.find(at);
};

export default function Canvas() {
  const doc = useStore((s) => s.doc);
  const selection = useStore((s) => s.selection);
  const group = useStore((s) => s.group);
  const snapshot = useStore((s) => s.snapshot);
  const flow = useStore((s) => s.flow);
  const showFlow = useStore((s) => s.showFlow);
  const running = useStore((s) => s.running);
  const wiring = useStore((s) => s.wiring);
  const placing = useStore((s) => s.placing);
  const fitTick = useStore((s) => s.fitTick);

  const wrap = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>({ x: 300, y: 200, k: 2 });
  const viewRef = useRef(view);
  useEffect(() => {
    viewRef.current = view;
  }, [view]);
  const [cursor, setCursor] = useState<[number, number] | null>(null);
  const [hover, setHover] = useState<{ ref: PinRef; cx: number; cy: number } | null>(null);
  /** Corners of the box being dragged to select parts, in grid units. */
  const [box, setBox] = useState<[number, number, number, number] | null>(null);
  /** Where the keyboard is on the bench, once it has been used. */
  const [spot, setSpot] = useState<[number, number] | null>(null);
  const [spoken, setSpoken] = useState("");
  const [ghost, setGhost] = useState<{ x: number; y: number } | null>(null);

  const toGrid = useCallback((clientX: number, clientY: number): [number, number] => {
    const r = wrap.current!.getBoundingClientRect();
    const v = viewRef.current;
    return [(clientX - r.left - v.x) / v.k / U, (clientY - r.top - v.y) / v.k / U];
  }, []);

  /* ----- fit to content ----- */
  /** True until the user pans or zooms by hand; then resizing no longer re-frames the circuit. */
  const autoFit = useRef(true);
  const fit = useCallback(() => {
    const el = wrap.current;
    if (!el) return;
    autoFit.current = true;
    const r = el.getBoundingClientRect();
    const b = bounds(useStore.getState().doc);
    const w = (b.x1 - b.x0) * U, h = (b.y1 - b.y0) * U;
    const pad = Math.min(72, r.width * 0.08);
    const k = Math.max(MIN_K, Math.min(3.2, (r.width - pad * 2) / w, (r.height - pad * 2) / h));
    setView({ k, x: r.width / 2 - (b.x0 * U + w / 2) * k, y: r.height / 2 - (b.y0 * U + h / 2) * k });
  }, []);
  useEffect(() => {
    fit();
  }, [fit, fitTick]);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      if (autoFit.current) fit();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [fit]);

  const zoomAt = useCallback((clientX: number, clientY: number, factor: number) => {
    autoFit.current = false;
    const r = wrap.current!.getBoundingClientRect();
    setView((v) => {
      const k = Math.max(MIN_K, Math.min(MAX_K, v.k * factor));
      const px = clientX - r.left, py = clientY - r.top;
      return { k, x: px - ((px - v.x) / v.k) * k, y: py - ((py - v.y) / v.k) * k };
    });
  }, []);

  useEffect(() => {
    const el = wrap.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  /* ----- pointer gestures: pan, pinch, drag parts ----- */
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<
    | { kind: "pan"; moved: boolean; lastX: number; lastY: number }
    | { kind: "pinch"; dist: number }
    | { kind: "box"; gx: number; gy: number; had: string[] }
    | { kind: "part"; id: string; from: Doc; riders: Set<string>; gx: number; gy: number; moved: boolean }
    | null
  >(null);
  const wireDown = useRef<{ x: number; y: number } | null>(null);
  /** How things stood before the finger now on a pin touched it, in case it turns out to be half a pinch. */
  const beforePin = useRef<{ doc: Doc; wiring: PinRef | null } | null>(null);

  const pinAt = (target: EventTarget | null): PinRef | null => {
    const el = target as HTMLElement | null;
    const part = el?.dataset?.part;
    const pin = el?.dataset?.pin;
    return part && pin ? { part, pin } : null;
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    const st = useStore.getState();
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    setSpot(null);
    if (pointers.current.size === 2) {
      // A second finger turns a part drag into a zoom: put the part back where it was.
      if (gesture.current?.kind === "part") st.set({ doc: gesture.current.from });
      // ...and takes back a wire that the first finger started or finished.
      if (beforePin.current) {
        if (st.doc !== beforePin.current.doc) st.undo();
        st.set({ wiring: beforePin.current.wiring });
        beforePin.current = wireDown.current = null;
      }
      setBox(null);
      const [a, b] = Array.from(pointers.current.values());
      gesture.current = { kind: "pinch", dist: Math.hypot(a.x - b.x, a.y - b.y) };
      return;
    }
    const pin = pinAt(e.target);
    if (pin) {
      wireDown.current = st.wiring ? null : { x: e.clientX, y: e.clientY };
      beforePin.current = { doc: st.doc, wiring: st.wiring };
      st.pinClicked(pin);
      return;
    }
    const wireId = (e.target as HTMLElement).dataset?.wire;
    if (wireId) {
      st.set({ selection: { kind: "wire", id: wireId }, group: [], wiring: null });
      return;
    }
    const partEl = (e.target as Element).closest?.("[data-body]") as HTMLElement | null;
    if (partEl) {
      const id = partEl.dataset.body!;
      if (e.shiftKey) {
        st.toggleSelected(id);
        return;
      }
      const [gx, gy] = toGrid(e.clientX, e.clientY);
      // Dragging one of several selected parts takes the others along.
      const chosen = selectedParts(st);
      const together = chosen.includes(id) ? chosen : [id];
      gesture.current = { kind: "part", id, from: st.doc, riders: withRiders(st.doc, together), gx, gy, moved: false };
      st.set({ selection: { kind: "part", id }, group: together.length > 1 ? together : [], wiring: null });
      wrap.current!.setPointerCapture(e.pointerId);
      return;
    }
    if (e.shiftKey) {
      const [gx, gy] = toGrid(e.clientX, e.clientY);
      gesture.current = { kind: "box", gx, gy, had: selectedParts(st) };
      wrap.current!.setPointerCapture(e.pointerId);
      return;
    }
    gesture.current = { kind: "pan", moved: false, lastX: e.clientX, lastY: e.clientY };
    wrap.current!.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const g = gesture.current;
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (g?.kind === "pinch" && pointers.current.size >= 2) {
      const [a, b] = Array.from(pointers.current.values());
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, dist / g.dist);
      g.dist = dist;
      return;
    }
    if (g?.kind === "pan") {
      const dx = e.clientX - g.lastX, dy = e.clientY - g.lastY;
      if (Math.abs(dx) + Math.abs(dy) > 2) {
        g.moved = true;
        autoFit.current = false;
      }
      g.lastX = e.clientX;
      g.lastY = e.clientY;
      setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy }));
      return;
    }
    if (g?.kind === "box") {
      const [x, y] = toGrid(e.clientX, e.clientY);
      const b = { x0: Math.min(x, g.gx), y0: Math.min(y, g.gy), x1: Math.max(x, g.gx), y1: Math.max(y, g.gy) };
      setBox([b.x0, b.y0, b.x1, b.y1]);
      const st = useStore.getState();
      // Small parts need only be touched. A breadboard must be enclosed, or it would always join in.
      const inside = st.doc.parts.filter((p) => {
        const q = partBox(p);
        if (p.type === "breadboard") return q.x0 >= b.x0 && q.x1 <= b.x1 && q.y0 >= b.y0 && q.y1 <= b.y1;
        return q.x0 < b.x1 && q.x1 > b.x0 && q.y0 < b.y1 && q.y1 > b.y0;
      }).map((p) => p.id);
      st.selectParts([...new Set([...g.had, ...inside])]);
      return;
    }
    if (g?.kind === "part") {
      const [gx, gy] = toGrid(e.clientX, e.clientY);
      const dx = Math.round(gx - g.gx), dy = Math.round(gy - g.gy);
      if (dx || dy) g.moved = true;
      const parts = g.from.parts.map((p) => (g.riders.has(p.id) ? { ...p, x: p.x + dx, y: p.y + dy } : p));
      useStore.getState().set({ doc: { ...g.from, parts } });
      return;
    }
    const st = useStore.getState();
    if (st.wiring) setCursor(toGrid(e.clientX, e.clientY));
    const pin = pinAt(e.target);
    if (pin) {
      const r = wrap.current!.getBoundingClientRect();
      setHover({ ref: pin, cx: e.clientX - r.left, cy: e.clientY - r.top });
    }
    else if (hover) setHover(null);
  };

  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    beforePin.current = null;
    const g = gesture.current;
    const st = useStore.getState();
    if (g?.kind === "pinch") {
      gesture.current = null;
      return;
    }
    gesture.current = null;
    if (g?.kind === "pan") {
      if (!g.moved) st.set({ selection: null, group: [], wiring: null });
      return;
    }
    if (g?.kind === "box") {
      setBox(null);
      return;
    }
    if (g?.kind === "part") {
      const cur = st.doc.parts.find((p) => p.id === g.id);
      if (!cur || !g.moved) {
        // A plain click on one of a group picks out just that one.
        st.set({ doc: g.from, group: [] });
        return;
      }
      if (!st.movePart(g.id, cur.x, cur.y, g.from)) {
        st.set({ doc: g.from });
        st.say("Those holes are already taken.");
      }
      return;
    }
    // Drag-to-wire: released over a different pin after a real drag.
    const down = wireDown.current;
    wireDown.current = null;
    if (st.wiring && down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 10) {
      const pin = pinAt(document.elementFromPoint(e.clientX, e.clientY));
      if (pin) st.pinClicked(pin);
    }
  };

  /** Everything but the breadboards, back to front. */
  const others = useMemo(
    () => doc.parts.filter((p) => p.type !== "breadboard").sort((a, b) => a.y - b.y || a.x - b.x),
    [doc.parts],
  );

  /* ----- keyboard: a cursor that moves from hole to hole ----- */
  const describe = (x: number, y: number): string => {
    const { doc: d, snapshot: snap } = useStore.getState();
    const ref = pinAtGrid(d, x, y);
    if (ref) {
      const part = d.parts.find((p) => p.id === ref.part)!;
      const pin = findPin(part, ref.pin)!;
      const volts = snap ? voltageAt(snap, d, ref) : undefined;
      return `${part.type === "breadboard" ? `Hole ${pin.label}` : `${CATALOG[part.type].name}, ${pin.label}`}${volts === undefined ? "" : `, ${formatSI(volts, "V")}`}`;
    }
    const part = partAtGrid(d, x, y);
    return part ? CATALOG[part.type].name : "Empty bench";
  };
  const goTo = (x: number, y: number) => {
    setSpot([x, y]);
    setCursor([x, y]);
    setSpoken(describe(x, y));
    // Follow the cursor when it leaves the view.
    const r = wrap.current!.getBoundingClientRect();
    const v = viewRef.current;
    const px = x * U * v.k + v.x, py = y * U * v.k + v.y;
    const dx = px < 30 ? 30 - px : px > r.width - 30 ? r.width - 30 - px : 0;
    const dy = py < 30 ? 30 - py : py > r.height - 30 ? r.height - 30 - py : 0;
    if (dx || dy) {
      autoFit.current = false;
      setView((w) => ({ ...w, x: w.x + dx, y: w.y + dy }));
    }
  };
  const startSpot = (): [number, number] => {
    const r = wrap.current!.getBoundingClientRect();
    const v = viewRef.current;
    return [Math.round((r.width / 2 - v.x) / v.k / U), Math.round((r.height / 2 - v.y) / v.k / U)];
  };
  /** What each key is holding down. Shift or the selection may have changed by the time it comes up. */
  const heldKeys = useRef(new Map<string, string>());
  const hold = (e: React.KeyboardEvent, id: string) => {
    if (e.repeat) return;
    heldKeys.current.set(e.code, id);
    useStore.getState().setPressed(id, true);
  };
  const letGo = (e: React.KeyboardEvent) => {
    const id = heldKeys.current.get(e.code);
    if (id === undefined) return;
    heldKeys.current.delete(e.code);
    useStore.getState().setPressed(id, false);
  };
  /** A selected button or keypad key can be held down from the keyboard. */
  const pressKey = (e: React.KeyboardEvent): boolean => {
    const st = useStore.getState();
    const [id, more] = selectedParts(st);
    const part = more ? undefined : st.doc.parts.find((p) => p.id === id);
    if (!part || e.ctrlKey || e.metaKey) return false;
    if (e.key === " " && PUSHED.has(part.type)) hold(e, part.id);
    else if (e.key === " " && part.type === "switch") {
      if (!e.repeat) st.setProp(part.id, "pos", Number(part.props.pos) === 1 ? 0 : 1);
    } else if (part.type === "keypad" && KEYPAD_KEYS.test(e.key)) hold(e, `${part.id}:${e.key.toUpperCase()}`);
    else return inputKey(part, e.key);
    return true;
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.target !== wrap.current) return;
    if (pressKey(e)) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const st = useStore.getState();
    const by = e.shiftKey ? 5 : 1;
    const step = ({ ArrowLeft: [-by, 0], ArrowRight: [by, 0], ArrowUp: [0, -by], ArrowDown: [0, by] } as Record<string, [number, number]>)[e.key];
    const [x, y] = spot ?? startSpot();
    if (step) {
      if (st.selection?.kind === "part" && !st.wiring) st.nudge(step[0], step[1]);
      else goTo(spot ? x + step[0] : x, spot ? y + step[1] : y);
    } else if (e.key === "n" || e.key === "p") {
      // Every pin that is not a breadboard hole, in reading order of the parts.
      const pins = others.flatMap((p) => CATALOG[p.type].pins.map((q) => pinPos(p, q)));
      if (!pins.length) return;
      const at = pins.findIndex(([a, b]) => a === x && b === y);
      const next = pins[(at < 0 ? (e.key === "n" ? 0 : pins.length - 1) : at + (e.key === "n" ? 1 : pins.length - 1)) % pins.length];
      st.set({ selection: null, group: [] });
      goTo(next[0], next[1]);
    } else if (e.key === "Enter") {
      if (!spot) return goTo(x, y);
      const pin = pinAtGrid(st.doc, x, y);
      if (pin) {
        const before = st.doc.wires.length;
        st.pinClicked(pin);
        const now = useStore.getState();
        setSpoken(now.doc.wires.length > before ? `Wire joined to ${describe(x, y)}` : now.wiring ? `Wire started at ${describe(x, y)}` : describe(x, y));
        // Stay with the cursor, so the next arrow key moves it and not the new wire's selection.
        if (now.doc.wires.length > before) now.set({ selection: null });
      } else {
        const part = partAtGrid(st.doc, x, y);
        if (part && !st.wiring) {
          st.select({ kind: "part", id: part.id });
          setSpoken(`${CATALOG[part.type].name} selected. Arrow keys move it.`);
        }
      }
    } else if (e.key === "Escape") {
      if (!st.wiring && !st.selection) setSpot(null);
      return; // the page's own Escape clears the wire and the selection
    } else return;
    e.preventDefault();
  };

  /* ----- placing a part dragged from the drawer ----- */
  useEffect(() => {
    if (!placing) return;
    const inside = (x: number, y: number) => {
      const r = wrap.current!.getBoundingClientRect();
      return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    };
    const move = (e: PointerEvent) => {
      if (!inside(e.clientX, e.clientY)) return setGhost(null);
      const [gx, gy] = toGrid(e.clientX, e.clientY);
      setGhost({ x: Math.round(gx), y: Math.round(gy) });
    };
    const up = (e: PointerEvent) => {
      const st = useStore.getState();
      const type = st.placing as PartType;
      st.set({ placing: null });
      setGhost(null);
      if (inside(e.clientX, e.clientY)) {
        const [gx, gy] = toGrid(e.clientX, e.clientY);
        st.addPart(type, gx, gy);
      } else {
        // A plain click in the drawer: drop it in the middle of the view.
        const r = wrap.current!.getBoundingClientRect();
        const [cx, cy] = toGrid(r.left + r.width / 2, r.top + r.height / 2);
        const box = CATALOG[type].box;
        let x = Math.round(cx - box.x - box.w / 2), y = Math.round(cy - box.y - box.h / 2);
        for (let tries = 0; tries < 12; tries++) {
          const probe: Part = { id: "__new", type, x, y, rot: 0, props: {} };
          const overlap = st.doc.parts.some((p) => p.type === type && p.x === x && p.y === y);
          if (!overlap && !collides(st.doc, probe)) break;
          x += 2;
          y += 2;
        }
        st.addPart(type, x, y);
      }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, [placing, toGrid]);

  /* ----- derived drawing data ----- */
  const boards = doc.parts.filter((p) => p.type === "breadboard");
  const hoverInfo = useMemo(() => {
    if (!hover) return null;
    const part = doc.parts.find((p) => p.id === hover.ref.part);
    const pin = part && findPin(part, hover.ref.pin);
    if (!part || !pin) return null;
    const volts = running || snapshot ? (snapshot ? voltageAt(snapshot, doc, hover.ref) : undefined) : undefined;
    const strip = part.type === "breadboard" ? HOLES.find((h) => h.id === pin.id)?.strip : undefined;
    return { part, pin, volts, strip };
  }, [hover, doc, snapshot, running]);

  const isSelected = (id: string) => selection?.kind === "part" && (selection.id === id || (group.includes(selection.id) && group.includes(id)));
  const wiringPos = wiring ? refPos(doc, wiring) : null;
  const transform = `translate(${view.x} ${view.y}) scale(${view.k})`;
  const dot = 10 * view.k;

  return (
    <div
      ref={wrap}
      className={`canvas${wiring ? " is-wiring" : ""}`}
      tabIndex={0}
      role="application"
      aria-label="Circuit workbench"
      aria-describedby="bench-keys"
      onKeyDown={onKeyDown}
      onKeyUp={(e) => {
        releaseKey(e.key);
        letGo(e);
      }}
      onBlur={() => {
        releaseKeys();
        heldKeys.current.clear();
        if (useStore.getState().pressed.size) useStore.getState().set({ pressed: new Set() });
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onPointerLeave={() => setHover(null)}
      style={{
        backgroundSize: `${dot * 5}px ${dot * 5}px`,
        backgroundPosition: `${view.x}px ${view.y}px`,
      }}
    >
      <p id="bench-keys" className="sr-only">Arrow keys move the cursor, or the selected part. N and P jump between pins. Enter starts or finishes a wire, or selects the part under the cursor.</p>
      <p className="sr-only" role="status">{spoken}</p>
      <svg width="100%" height="100%">
        <g transform={transform}>
          {boards.map((b) => (
            <g key={b.id} transform={`translate(${b.x * U} ${b.y * U})`} className="part">
              <g data-body={b.id} className="part-body board-body">
                <PartGraphic part={b} />
              </g>
              {hoverInfo?.strip && hoverInfo.part.id === b.id && <StripHighlight strip={hoverInfo.strip} />}
              <HoleTargets board={b.id} />
              {isSelected(b.id) && <SelectionBox type="breadboard" />}
            </g>
          ))}

          {others.map((p) => (
            <g key={p.id} transform={`translate(${p.x * U} ${p.y * U}) rotate(${p.rot * 90})`} className="part">
              <g data-body={p.id} className="part-body">
                <PartGraphic part={p} live={snapshot?.parts[p.id]} />
              </g>
              {isSelected(p.id) && <SelectionBox type={p.type} />}
            </g>
          ))}

          {doc.wires.map((w) => {
            const a = refPos(doc, w.a), b = refPos(doc, w.b);
            if (!a || !b) return null;
            const d = wirePath(a, b);
            const amps = snapshot?.wires[w.id] ?? 0;
            const selected = selection?.kind === "wire" && selection.id === w.id;
            return (
              <g key={w.id} className="wire">
                {selected && <path d={d} className="wire-selected" />}
                <path d={d} stroke="var(--wire-edge)" strokeWidth={4.4} fill="none" strokeLinecap="round" transform="translate(0 0.8)" />
                <path d={d} stroke={w.color} strokeWidth={3.4} fill="none" strokeLinecap="round" />
                <path d={d} stroke="#fff" strokeOpacity={0.28} strokeWidth={0.9} fill="none" strokeLinecap="round" transform="translate(-0.5 -0.6)" />
                {showFlow && Math.abs(amps) > 1e-6 && (
                  <path d={d} className="wire-flow" strokeDashoffset={-(flow[w.id] ?? 0)} />
                )}
                {[a, b].map((pt, i) => (
                  <g key={i}>
                    <circle cx={pt[0] * U} cy={pt[1] * U} r={2.5} fill="#55595e" />
                    <circle cx={pt[0] * U} cy={pt[1] * U} r={1.5} fill="#d9dcdf" />
                  </g>
                ))}
                <path d={d} className="wire-hit" data-wire={w.id} />
              </g>
            );
          })}

          {/* free part pins sit above everything so wires can start from them */}
          {others.map((p) =>
            CATALOG[p.type].pins.map((pin) => {
              const [x, y] = pinPos(p, pin);
              return <circle key={`${p.id}.${pin.id}`} cx={x * U} cy={y * U} r={4.4} className="pin-hit" data-part={p.id} data-pin={pin.id} />;
            }),
          )}

          {wiringPos && (
            <>
              <circle cx={wiringPos[0] * U} cy={wiringPos[1] * U} r={5.5} className="wire-start" />
              {cursor && <path d={wirePath(wiringPos, cursor)} className="wire-preview" />}
            </>
          )}

          {spot && (
            <g pointerEvents="none" transform={`translate(${spot[0] * U} ${spot[1] * U})`}>
              <circle r={6.5} className="key-spot" />
              <path d="M-9 0H-5M5 0H9M0 -9V-5M0 5V9" className="key-spot" />
            </g>
          )}
          {box && <rect x={box[0] * U} y={box[1] * U} width={(box[2] - box[0]) * U} height={(box[3] - box[1]) * U} className="select-box" />}

          {ghost && placing && (
            <g transform={`translate(${ghost.x * U} ${ghost.y * U})`} opacity={0.6} pointerEvents="none">
              <PartGraphic part={{ id: "__ghost", type: placing, x: 0, y: 0, rot: 0, props: { ...CATALOG[placing].defaults } }} />
            </g>
          )}
        </g>
      </svg>

      {hoverInfo && hover && (
        <div className="probe" style={{ left: hover.cx + 14, top: hover.cy + 14 }}>
          <span>{hoverInfo.part.type === "breadboard" ? hoverInfo.pin.label : `${CATALOG[hoverInfo.part.type].name} · ${hoverInfo.pin.label}`}</span>
          {hoverInfo.volts !== undefined && <b>{formatSI(Math.abs(hoverInfo.volts) < 5e-4 ? 0 : hoverInfo.volts, "V")}</b>}
        </div>
      )}

      {wiring && <div className="hint">Click another pin or hole to finish the wire. Esc cancels.</div>}

      <div className="zoom" onPointerDown={(e) => e.stopPropagation()}>
        <button type="button" aria-label="Zoom out" onClick={() => { const r = wrap.current!.getBoundingClientRect(); zoomAt(r.left + r.width / 2, r.top + r.height / 2, 1 / 1.3); }}>−</button>
        <button type="button" className="zoom-fit" onClick={fit}>Fit</button>
        <button type="button" aria-label="Zoom in" onClick={() => { const r = wrap.current!.getBoundingClientRect(); zoomAt(r.left + r.width / 2, r.top + r.height / 2, 1.3); }}>+</button>
      </div>
    </div>
  );
}

/** The 400 clickable holes never change, so they are drawn once rather than on every frame. */
const HoleTargets = memo(function HoleTargets({ board }: { board: string }) {
  return (
    <>
      {HOLES.map((h) => (
        <circle key={h.id} cx={h.x * U} cy={h.y * U} r={4.4} className="pin-hit" data-part={board} data-pin={h.id} />
      ))}
    </>
  );
});

function SelectionBox({ type }: { type: PartType }) {
  const b = CATALOG[type].box;
  return <rect x={b.x * U - 3} y={b.y * U - 3} width={b.w * U + 6} height={b.h * U + 6} rx={5} className="selection" />;
}

/** Shows which holes are joined inside the breadboard. */
function StripHighlight({ strip }: { strip: string }) {
  const holes = HOLES.filter((h) => h.strip === strip);
  const xs = holes.map((h) => h.x), ys = holes.map((h) => h.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  return <rect x={x0 * U - 4} y={y0 * U - 4} width={(x1 - x0) * U + 8} height={(y1 - y0) * U + 8} rx={4} className="strip" />;
}
