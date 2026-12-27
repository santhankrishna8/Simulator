"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { buildDiagram, type Diagram } from "@/schematic/diagram";
import { diagramSvg, drawDiagram, viewOf, type Group, type View } from "@/schematic/draw";
import { fileName, savePicture, type PictureKind } from "@/schematic/pictures";
import { formatSI } from "@/sim/catalog";
import { useStore } from "@/store";
import { HitArea, Prims, SVG_STYLE } from "./SchematicDrawing";
import { useModal } from "./useModal";

const ACCENT = "#0d7480";
const volts = (v: number) => formatSI(Math.abs(v) < 5e-4 ? 0 : v, "V");

/**
 * Net voltages, averaged over a quarter of a second. A pin doing PWM would otherwise flicker
 * between 0 and 5 V too fast to read.
 */
function useNetVolts(dia: Diagram, active: boolean): Record<string, number> | null {
  const [shown, setShown] = useState<Record<string, number> | null>(null);
  useEffect(() => {
    if (!active) return;
    const sum: Record<string, number> = {};
    let frames = 0;
    const read = () => {
      const { snapshot } = useStore.getState();
      if (!snapshot) return;
      for (const n of dia.nets) sum[n.id] = (sum[n.id] ?? 0) + (snapshot.volts[n.probe] ?? NaN);
      frames++;
    };
    const show = () => {
      if (!useStore.getState().snapshot) setShown(null);
      else if (frames) setShown(Object.fromEntries(Object.entries(sum).map(([k, v]) => [k, v / frames])));
      for (const k of Object.keys(sum)) delete sum[k];
      frames = 0;
    };
    read();
    const first = setTimeout(show, 0);
    const unsub = useStore.subscribe((s, prev) => s.snapshot !== prev.snapshot && read());
    const id = setInterval(() => (frames || !useStore.getState().snapshot) && show(), 250);
    return () => {
      clearTimeout(first);
      clearInterval(id);
      unsub();
    };
  }, [dia, active]);
  return shown;
}

const Item = memo(function Item({ group, lit, pressed, onHover, onPick }: { group: Group; lit: "no" | "yes" | "near"; pressed: boolean; onHover: (key: string | null) => void; onPick: (g: Group, byKey?: boolean) => void }) {
  return (
    <g
      className="schematic-item"
      role="button"
      tabIndex={0}
      data-symbol={group.part}
      data-net={group.net === undefined ? undefined : group.title}
      aria-label={group.part ? group.title : `Connection ${group.title}`}
      aria-pressed={pressed}
      onPointerEnter={(e) => e.pointerType === "mouse" && onHover(group.key)}
      onPointerLeave={() => onHover(null)}
      onFocus={(e) => e.currentTarget.matches(":focus-visible") && onHover(group.key)}
      onBlur={() => onHover(null)}
      onClick={() => onPick(group)}
      onKeyDown={(e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        onPick(group, true);
      }}
    >
      <HitArea prims={group.prims} />
      <Prims prims={group.prims} ink={lit === "no" ? undefined : ACCENT} bolder={lit === "yes" ? 1.3 : 0} />
    </g>
  );
});

function Viewer({ dia, title }: { dia: Diagram; title: string }) {
  const groups = useMemo(() => drawDiagram(dia), [dia]);
  const whole = useMemo(() => viewOf(dia), [dia]);
  const [view, setView] = useState<View>(whole);
  const [hover, setHover] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(() => {
    const { selection } = useStore.getState();
    return selection?.kind === "part" ? `part:${selection.id}` : null;
  });
  const svg = useRef<SVGSVGElement>(null);
  const hasSnapshot = useStore((s) => !!s.snapshot);
  const live = useNetVolts(dia, true);
  const { select, say } = useStore.getState();

  const zoom = useCallback((factor: number, at?: { x: number; y: number }) => {
    setView((v) => {
      const w = Math.min(whole.w * 1.5, Math.max(120, v.w * factor)), k = w / v.w;
      const c = at ?? { x: v.x + v.w / 2, y: v.y + v.h / 2 };
      return { x: c.x - (c.x - v.x) * k, y: c.y - (c.y - v.y) * k, w, h: v.h * k };
    });
  }, [whole]);

  /** Drawing units per screen pixel, and a screen point in the drawing. */
  const toDrawing = (clientX: number, clientY: number) => {
    const m = svg.current!.getScreenCTM()!.inverse();
    return { x: clientX * m.a + m.e, y: clientY * m.d + m.f, k: m.a };
  };

  // React listens for wheel events passively, which would scroll the dialog as well.
  useEffect(() => {
    const el = svg.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      zoom(Math.exp(Math.max(-120, Math.min(120, e.deltaY)) * 0.002), toDrawing(e.clientX, e.clientY));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoom]);

  // One finger or the mouse moves the drawing, two fingers zoom it.
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const dragged = useRef(0);
  const down = (e: React.PointerEvent) => {
    if (!fingers.current.size) dragged.current = 0;
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const move = (e: React.PointerEvent) => {
    const old = fingers.current.get(e.pointerId);
    if (!old) return;
    const now = { x: e.clientX, y: e.clientY };
    const { k } = toDrawing(0, 0);
    const others = [...fingers.current].filter(([id]) => id !== e.pointerId).map(([, p]) => p);
    dragged.current += Math.hypot(now.x - old.x, now.y - old.y);
    // Wait until it is clearly a drag, so that a click still reaches the part under it.
    if (dragged.current > 4 && !svg.current!.hasPointerCapture(e.pointerId)) svg.current!.setPointerCapture(e.pointerId);
    fingers.current.set(e.pointerId, now);
    if (others.length) {
      const o = others[0], was = Math.hypot(old.x - o.x, old.y - o.y), is = Math.hypot(now.x - o.x, now.y - o.y);
      if (was > 0 && is > 0) zoom(was / is, toDrawing((now.x + o.x) / 2, (now.y + o.y) / 2));
    } else if (dragged.current > 4) setView((v) => ({ ...v, x: v.x - (now.x - old.x) * k, y: v.y - (now.y - old.y) * k }));
  };
  const up = (e: React.PointerEvent) => fingers.current.delete(e.pointerId);

  const pick = useCallback((g: Group, byKey = false) => {
    // The click that ends a drag is not meant for what is under it.
    if (!byKey && dragged.current > 4) {
      dragged.current = 0;
      return;
    }
    setPicked((p) => (p === g.key ? null : g.key));
    if (g.part) select({ kind: "part", id: g.part });
  }, [select]);

  const keys = (e: React.KeyboardEvent) => {
    const step = view.w * 0.1;
    const pan: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (pan[e.key]) setView((v) => ({ ...v, x: v.x + pan[e.key][0], y: v.y + pan[e.key][1] }));
    else if (e.key === "+" || e.key === "=") zoom(0.8);
    else if (e.key === "-") zoom(1.25);
    else if (e.key === "0") setView(whole);
    else return;
    e.preventDefault();
  };

  const active = hover ?? picked;
  const net = dia.nets.find((n) => `net:${n.id}` === active);
  const near = new Set(net?.parts.map((p) => `part:${p}`));
  // What is lit is drawn last, so nothing covers it.
  const order = useMemo(() => [...groups].sort((a, b) => Number(!!a.net) - Number(!!b.net)), [groups]);

  const save = (kind: PictureKind) => {
    void savePicture(diagramSvg(dia, `Schematic: ${title}`), `${fileName(title)}-schematic`, kind).catch(() => say("The picture could not be saved. Try the other format."));
  };

  return (
    <>
      <div className="schematic-stage">
        <svg
          ref={svg} viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`} style={SVG_STYLE} role="group" aria-label="Schematic. Arrow keys move it, plus and minus zoom."
          onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={keys}
          onClick={(e) => { if (e.target === e.currentTarget && dragged.current <= 4) setPicked(null); }}
        >
          {order.map((g) => <Item key={g.key} group={g} lit={g.key === active ? "yes" : near.has(g.key) ? "near" : "no"} pressed={g.key === picked} onHover={setHover} onPick={pick} />)}
          {live && dia.nets.map((n) => n.at && isFinite(live[n.id]) && (
            <text key={n.id} className="schematic-volts" x={n.at.x * 10} y={n.at.y * 10} fontSize={10} textAnchor="middle" fill={ACCENT}>{volts(live[n.id])}</text>
          ))}
        </svg>
        <div className="zoom" role="group" aria-label="Zoom">
          <button type="button" onClick={() => zoom(1.25)} aria-label="Zoom out">−</button>
          <button type="button" className="zoom-fit" onClick={() => setView(whole)}>Fit</button>
          <button type="button" onClick={() => zoom(0.8)} aria-label="Zoom in">+</button>
        </div>
      </div>
      <footer className="schematic-foot">
        <p aria-live="polite"><Readout dia={dia} groups={groups} active={active} net={net} live={live} idle={!hasSnapshot} /></p>
        <div className="row">
          <button type="button" className="btn" onClick={() => save("png")}>Save as PNG</button>
          <button type="button" className="btn" onClick={() => save("svg")}>Save as SVG</button>
        </div>
      </footer>
    </>
  );
}

function Readout({ dia, groups, active, net, live, idle }: { dia: Diagram; groups: Group[]; active: string | null; net?: Diagram["nets"][number]; live: Record<string, number> | null; idle: boolean }) {
  const part = groups.find((g) => g.key === active && g.part);
  const reading = useStore((s) => (part ? s.snapshot?.parts[part.part!] : undefined));
  if (net) {
    const v = live?.[net.id];
    const names = net.parts.map((id) => groups.find((g) => g.part === id)?.title).filter(Boolean);
    const joins = [...new Set(names)].join(", ");
    return <><b>{net.name}</b>{v !== undefined && isFinite(v) ? <> is at <b>{volts(v)}</b></> : null}. It joins {joins}.</>;
  }
  if (part) {
    // Only a part with two ends has one voltage and one current. The voltage is averaged like those on
    // the drawing, so that the numbers agree.
    const el = dia.items.find((p) => p.el.id === part.part)?.el;
    const across = live && el?.kind === "two" ? Math.abs(live[el.terms[0].net] - live[el.terms[1].net]) : NaN;
    return <><b>{part.title}</b>{reading && isFinite(across) ? <>: {volts(across)} across it, {formatSI(Math.abs(reading.i) < 5e-7 ? 0 : Math.abs(reading.i), "A")} through it</> : null}. Selected parts are marked on the bench too.</>;
  }
  return <>Point at or tap a wire or a part. {idle ? "Run the simulation to see voltages here." : "The numbers beside the wires are voltages, measured from ground."}</>;
}

export default function Schematic() {
  const open = useStore((s) => s.schematicOpen);
  const doc = useStore((s) => s.doc);
  const title = useStore((s) => s.project.name);
  const { openSchematic } = useStore.getState();
  const ref = useRef<HTMLDivElement>(null);
  const close = useCallback(() => openSchematic(false), [openSchematic]);
  useModal(ref, open, close);
  const dia = useMemo(() => (open ? buildDiagram(doc) : null), [open, doc]);
  if (!dia) return null;
  return (
    <div className="modal-back" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div className="modal schematic" role="dialog" aria-modal="true" aria-labelledby="schematic-title" ref={ref}>
        <header>
          <div>
            <h2 id="schematic-title">Schematic</h2>
            <p>The same circuit, drawn with symbols. The breadboard is left out: only what is connected matters.</p>
          </div>
          <button type="button" className="btn" onClick={close}>Close</button>
        </header>
        {dia.items.length ? <Viewer key={dia.items.map((p) => p.el.id).join()} dia={dia} title={title} /> : <p className="muted schematic-empty">Put some parts on the bench first, then come back. The schematic is made from what is there.</p>}
      </div>
    </div>
  );
}
