"use client";

import { challengeById } from "@/challenges";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useState } from "react";
import { buzz } from "@/audio";
import { sim } from "@/sim/client";
import { selectedParts, useStore } from "@/store";
import Canvas from "./Canvas";
import Drawer from "./Drawer";
import Inspector from "./Inspector";
import BuildGuide from "./BuildGuide";
import Schematic from "./Schematic";
import Projects from "./Projects";
import LessonLibrary from "./LessonLibrary";
import ShareDialogs, { useShareLinks } from "./ShareDialogs";
import SpeedControl, { Clock } from "./SpeedControl";
import Tutor from "./Tutor";
import Welcome from "./Welcome";
import { GraphicsDefs } from "./PartGraphics";
import { ThemeButton } from "./Theme";

const Dock = dynamic(() => import("./Dock"), { ssr: false });

/** Keep the worker in sync with the store, and the store in sync with the worker. */
function useSimLink() {
  useEffect(() => {
    const st = useStore.getState();
    sim.onFrame = (frame) => useStore.getState().applyFrame(frame);
    sim.onError = (message) => {
      const s = useStore.getState();
      s.setRunning(false);
      s.say(`Simulation stopped: ${message}`);
    };
    st.restore();
    // Fired only for writes by other tabs.
    const onStorage = (e: StorageEvent) => useStore.getState().savedElsewhere(e.key);
    window.addEventListener("storage", onStorage);
    const unsub = useStore.subscribe((s, prev) => {
      if (s.doc !== prev.doc) sim.send({ t: "doc", doc: s.doc });
      if (s.pressed !== prev.pressed) sim.send({ t: "pressed", ids: Array.from(s.pressed) });
    });
    return () => {
      window.removeEventListener("storage", onStorage);
      unsub();
    };
  }, []);
}

/** Re-check the lesson's goals whenever something they depend on changes, at most once per frame. */
function useLessonChecks() {
  useEffect(() => {
    let queued = false;
    const unsub = useStore.subscribe((s, prev) => {
      if (!s.lesson) return;
      if (s.doc === prev.doc && s.code === prev.code && s.build === prev.build && s.running === prev.running && s.snapshot === prev.snapshot && s.serial === prev.serial && s.lesson === prev.lesson) return;
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        useStore.getState().evaluateLesson();
      });
    });
    return unsub;
  }, []);
}

function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable || el.closest(".cm-editor")) return;
      // A dialog is in front: the bench behind it must not react.
      if (document.querySelector('[aria-modal="true"]')) return;
      const st = useStore.getState();
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();
      if (mod && !e.shiftKey && !e.altKey && ["a", "c", "x", "v", "d"].includes(key)) {
        // Leave copying of ordinary text (a reading, the serial monitor) to the browser.
        if ((key === "c" || key === "x") && !window.getSelection()?.isCollapsed) return;
        if (key === "a" && el.closest(".serial-log, .tutor, .inspector")) return;
        if (key === "a") st.selectParts(st.doc.parts.map((p) => p.id));
        else if (key === "v") st.paste();
        else if (!selectedParts(st).length) return;
        else if (key === "d") st.duplicateSelected();
        else {
          st.copySelected();
          if (key === "x") st.deleteSelected();
        }
        e.preventDefault();
      } else if (e.key === "Escape") st.set({ wiring: null, selection: null, group: [], placing: null });
      else if (e.key === "Delete" || e.key === "Backspace") st.deleteSelected();
      else if (!mod && e.key.toLowerCase() === "r") st.rotateSelected();
      else if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) st.redo();
        else st.undo();
      } else if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        st.redo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

function Toast() {
  const toast = useStore((s) => s.toast);
  const set = useStore((s) => s.set);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => set({ toast: null }), 3600);
    return () => clearTimeout(id);
  }, [toast, set]);
  return (
    <div className="toast-wrap" role="status" aria-live="polite">
      {toast && <div className="toast" key={toast.key}>{toast.text}</div>}
    </div>
  );
}

export default function Workbench() {
  useSimLink();
  useLessonChecks();
  useShareLinks();
  useShortcuts();
  const running = useStore((s) => s.running);
  const building = useStore((s) => s.build.status === "building");
  const hasSnapshot = useStore((s) => !!s.snapshot);
  const canUndo = useStore((s) => s.past.length > 0);
  const canRedo = useStore((s) => s.future.length > 0);
  const showFlow = useStore((s) => s.showFlow);
  const sound = useStore((s) => s.sound);
  const dockOpen = useStore((s) => s.dockOpen);
  const danger = useStore((s) => s.snapshot?.warnings.filter((w) => w.level !== "info").length ?? 0);
  const lessonActive = useStore((s) => !!s.lesson);
  const challengeActive = useStore((s) => !!s.lesson && !!challengeById(s.lesson.id));
  const tutorOpen = useStore((s) => s.tutorOpen);
  const projectName = useStore((s) => s.project.name);
  const { set, undo, redo, toggleRun, resetSim, openLibrary, openTutor, openShare, openProjects, openSchematic } = useStore.getState();
  const [sheet, setSheet] = useState<"parts" | "inspect" | "code" | null>(null);

  // On small screens, open the inspector when something gets selected, and
  // clear the sheets when an example loads so the circuit is visible.
  useEffect(
    () =>
      useStore.subscribe((s, prev) => {
        if (!window.matchMedia("(max-width: 900px)").matches) return;
        if (s.lesson && s.lesson.id !== prev.lesson?.id) {
          // A lesson just started: show its first step, not the bare bench.
          setSheet("inspect");
          useStore.setState({ dockOpen: false });
        } else if (s.fitTick !== prev.fitTick) {
          setSheet(null);
          useStore.setState({ dockOpen: false });
        } else if (s.selection && s.selection !== prev.selection) setSheet("inspect");
      }),
    [],
  );

  const toggleSheet = (name: "parts" | "inspect" | "code") => {
    const next = sheet === name ? null : name;
    setSheet(next);
    set({ dockOpen: next === "code" });
  };

  return (
    <div className="bench" data-sheet={sheet ?? "none"} data-dock={dockOpen ? "open" : "closed"}>
      <GraphicsDefs />
      <header className="topbar">
        <div className="brand">
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden>
            <rect x="1.5" y="1.5" width="21" height="21" rx="5" fill="var(--accent)" />
            <path d="M5 12h3.2l1.6-4.4 3.2 8.8 1.8-4.4H19" fill="none" stroke="var(--on-accent)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <Link href="/start" className="brand-link" title="About the simulator">
            <span>Simulator</span>
          </Link>
          <button type="button" className="project-btn" onClick={() => openProjects(true)} title={`Projects: ${projectName}`} aria-label={`Projects. Open now: ${projectName}`}>
            <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden>
              <path d="M1.5 4A1.5 1.5 0 0 1 3 2.5h3l1.5 1.8H13a1.5 1.5 0 0 1 1.5 1.5V12a1.5 1.5 0 0 1-1.5 1.5H3A1.5 1.5 0 0 1 1.5 12z" fill="currentColor" />
            </svg>
            <span>{projectName}</span>
          </button>
        </div>

        <div className="tools">
          <button type="button" className={`btn lessons-btn${lessonActive ? " is-on" : ""}`} onClick={() => openLibrary(true)} aria-label="Lessons" title="Lessons and challenges">
            <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden>
              <path d="M2 4.5L8 2l6 2.5L8 7z" fill="currentColor" />
              <path d="M4 7.5v3c0 1 1.8 2 4 2s4-1 4-2v-3L8 9.2z" fill="currentColor" opacity="0.7" />
            </svg>
            <span className="label">Lessons</span>
          </button>
          <button type="button" className={`btn tutor-btn${tutorOpen ? " is-on" : ""}`} aria-pressed={tutorOpen} onClick={() => openTutor(!tutorOpen)} aria-label="Tutor">
            <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden>
              <path d="M8 1.5l1.4 3.6 3.6 1.4-3.6 1.4L8 11.5 6.6 7.9 3 6.5l3.6-1.4z" fill="currentColor" />
              <path d="M12.5 10.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z" fill="currentColor" opacity="0.7" />
            </svg>
            <span className="label">Tutor</span>
          </button>
          <button type="button" className="btn share-btn" onClick={() => openShare(true)} aria-label="Share this circuit">
            <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden>
              <circle cx="12" cy="3.5" r="2" fill="currentColor" /><circle cx="4" cy="8" r="2" fill="currentColor" /><circle cx="12" cy="12.5" r="2" fill="currentColor" />
              <path d="M5.8 7l4.4-2.5M5.8 9l4.4 2.5" stroke="currentColor" strokeWidth="1.3" fill="none" />
            </svg>
            <span className="label">Share</span>
          </button>
          <button type="button" className="btn schematic-btn" aria-label="Schematic" onClick={() => openSchematic(true)} title="Schematic: the circuit drawn with symbols">
            <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden>
              <path d="M1 8h3l1-3 2 6 2-6 2 6 1-3h3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span className="label">Schematic</span>
          </button>
          <span className="sep" />
          <button type="button" className="btn is-ghost" onClick={undo} disabled={!canUndo} title="Undo (Ctrl+Z)" aria-label="Undo"><svg className="tight-icon" viewBox="0 0 16 16" width="16" height="16" aria-hidden><path d="M6 3L2.5 6.5 6 10M3 6.5h6.5a4 4 0 0 1 0 7.5H7" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg><span className="tight-text">Undo</span></button>
          <button type="button" className="btn is-ghost" onClick={redo} disabled={!canRedo} title="Redo (Ctrl+Shift+Z)" aria-label="Redo"><svg className="tight-icon" viewBox="0 0 16 16" width="16" height="16" aria-hidden><path d="M10 3l3.5 3.5L10 10M13 6.5H6.5a4 4 0 0 0 0 7.5H9" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg><span className="tight-text">Redo</span></button>
          <span className="sep" />
          <button type="button" className="btn is-ghost toggle" aria-pressed={showFlow} onClick={() => set({ showFlow: !showFlow })}>
            <i /> Current flow
          </button>
          <button type="button" className="btn is-ghost toggle" aria-pressed={sound} onClick={() => { set({ sound: !sound }); if (sound) buzz(false); }}>
            <i /> Sound
          </button>
          <span className="sep" />
          <button type="button" className="btn is-ghost toggle code-toggle" aria-pressed={dockOpen} onClick={() => set({ dockOpen: !dockOpen })}>
            <i /> Code
          </button>
        </div>

        <div className="run">
          <ThemeButton />
          <Clock />
          {hasSnapshot && (
            <button type="button" className="btn" onClick={resetSim} aria-label="Reset">
              <svg className="tight-icon" viewBox="0 0 16 16" width="16" height="16" aria-hidden><path d="M3 8a5 5 0 1 0 1.6-3.7M4.3 1.8v2.9h2.9" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg><span className="tight-text">Reset</span>
            </button>
          )}
          <button type="button" className={`btn is-primary run-btn${running ? " is-running" : ""}`} onClick={() => void toggleRun()} disabled={building}>
            <svg viewBox="0 0 12 12" width="11" height="11" aria-hidden>
              {running ? <path d="M2 1h3v10H2zM7 1h3v10H7z" fill="currentColor" /> : <path d="M2.5 1l8 5-8 5z" fill="currentColor" />}
            </svg>
            {building ? "Building" : running ? "Pause" : "Run"}
          </button>
        </div>
      </header>

      <Drawer onPicked={() => setSheet(null)} />
      <main className="stage">
        <div className="stage-canvas">
          <Canvas />
          <SpeedControl />
          <Toast />
          <Tutor />
        </div>
        {dockOpen && <Dock />}
      </main>
      <Inspector />
      <LessonLibrary />
      <Projects />
      <ShareDialogs />
      <BuildGuide />
      <Schematic />
      <Welcome />

      <nav className="tabs" aria-label="Panels">
        <button type="button" aria-pressed={sheet === "parts"} onClick={() => toggleSheet("parts")}>Parts</button>
        <button type="button" aria-pressed={sheet === "code"} onClick={() => toggleSheet("code")}>Code</button>
        <button type="button" aria-pressed={sheet === "inspect"} onClick={() => toggleSheet("inspect")}>
          {challengeActive ? "Challenge" : lessonActive ? "Lesson" : "Inspect"}{danger > 0 && <em>{danger}</em>}
        </button>
      </nav>
    </div>
  );
}
