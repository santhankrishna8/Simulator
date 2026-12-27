"use client";

import { useRef } from "react";
import { Tick } from "./LessonCard";
import { useModal } from "./useModal";
import { CHALLENGES, type Challenge } from "@/challenges";
import { LESSONS } from "@/lessons";
import type { Lesson } from "@/lessons/types";
import { useStore } from "@/store";

/** A stable empty list: a selector that returns a new [] each call makes the store re-render forever. */
const NONE: number[] = [];

function Card({ lesson }: { lesson: Lesson }) {
  const done = useStore((s) => s.lessonDone[lesson.id] ?? NONE);
  const cur = useStore((s) => s.lesson);
  const start = useStore((s) => s.startLesson);
  const close = useStore((s) => s.openLibrary);
  const finished = done.length >= lesson.steps.length;
  const active = cur?.id === lesson.id && cur.step < lesson.steps.length;
  const nextStep = Math.min(lesson.steps.length - 1, Math.max(0, ...done.map((d) => d + 1)));
  const resume = done.length && !finished ? nextStep : 0;
  return (
    <li className="lib-card">
      <div className="lib-meta">
        <span>{lesson.level}</span>
        <span>{lesson.minutes} min</span>
        <span>{lesson.steps.length} steps</span>
      </div>
      <h3>{lesson.title}</h3>
      <p>{lesson.summary}</p>
      <div className="lib-foot">
        <div className="lib-progress" role="img" aria-label={`${done.length} of ${lesson.steps.length} steps done`}>
          {lesson.steps.map((_, i) => <i key={i} className={done.includes(i) ? "is-done" : ""} />)}
        </div>
        <button type="button" className="btn is-primary" onClick={() => (active ? close(false) : start(lesson.id, resume))}>
          {active || (done.length && !finished) ? "Continue" : finished ? "Do it again" : "Start"}
        </button>
      </div>
    </li>
  );
}

function ChallengeItem({ challenge: c }: { challenge: Challenge }) {
  const solved = useStore((s) => !!s.lessonDone[c.id]?.length);
  const active = useStore((s) => s.lesson?.id === c.id);
  const before = useStore((s) => s.projects.find((p) => p.lesson?.id === c.id)?.id);
  const { startLesson, openProject, openLibrary } = useStore.getState();
  const carryOn = () => {
    if (!active && before) openProject(before);
    openLibrary(false);
  };
  const begun = active || !!before;
  return (
    <li className="lib-card">
      <div className="lib-meta">
        <span>{c.difficulty}</span>
        {solved && <span className="lib-solved"><Tick on /> Solved</span>}
      </div>
      <h3>{c.title}</h3>
      <p>{c.summary}</p>
      <div className="lib-foot is-end">
        {begun && <button type="button" className="btn is-ghost" onClick={() => startLesson(c.id)} aria-label={`Start over: ${c.title}`}>Start over</button>}
        <button type="button" className="btn is-primary" onClick={begun ? carryOn : () => startLesson(c.id)} aria-label={`${begun ? "Continue" : solved ? "Do it again" : "Start"}: ${c.title}`}>
          {begun ? "Continue" : solved ? "Do it again" : "Start"}
        </button>
      </div>
    </li>
  );
}

export default function LessonLibrary() {
  const tab = useStore((s) => s.libraryTab);
  const solved = useStore((s) => CHALLENGES.filter((c) => s.lessonDone[c.id]?.length).length);
  const open = useStore((s) => s.libraryOpen);
  const close = useStore((s) => s.openLibrary);
  const ref = useRef<HTMLDivElement>(null);

  useModal(ref, open, () => close(false));

  if (!open) return null;
  const groups: [string, string, Lesson[]][] = [
    ["Circuits", "No code. Build with a battery and a breadboard.", LESSONS.filter((l) => l.track === "circuits")],
    ["Arduino", "Wire a board and write the sketch.", LESSONS.filter((l) => l.track === "arduino")],
  ];
  return (
    <div className="modal-back" onPointerDown={(e) => e.target === e.currentTarget && close(false)}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="lib-title" ref={ref}>
        <header>
          <div>
            <h2 id="lib-title">Learn by building</h2>
            <p>
              {tab === "lessons"
                ? "Each lesson is a short series of steps. The bench checks your circuit as you go, so you always know if you are on track."
                : "Each challenge says what to make, not how. Build it your own way, and the bench tells you when it works."}
            </p>
            <div className="seg lib-tabs" role="tablist" aria-label="What to do">
              <button type="button" role="tab" aria-selected={tab === "lessons"} onClick={() => close(true, "lessons")}>Lessons</button>
              <button type="button" role="tab" aria-selected={tab === "challenges"} onClick={() => close(true, "challenges")}>
                Challenges <small>{solved} of {CHALLENGES.length}<span className="sr-only"> solved</span></small>
              </button>
            </div>
          </div>
          <button type="button" className="btn" onClick={() => close(false)}>Close</button>
        </header>
        <div className="modal-body">
          {tab === "challenges" ? (["circuits", "arduino"] as const).map((track) => (
            <section key={track}>
              <h3>{track === "circuits" ? "Circuits" : "Arduino"}</h3>
              <p className="muted">{track === "circuits" ? "No code. Only parts and wires." : "Some wiring, and a sketch of your own."}</p>
              <ul className="lib-grid">{CHALLENGES.filter((c) => c.track === track).map((c) => <ChallengeItem key={c.id} challenge={c} />)}</ul>
            </section>
          )) : groups.map(([name, blurb, items]) => (
            <section key={name}>
              <h3>{name}</h3>
              <p className="muted">{blurb}</p>
              <ul className="lib-grid">{items.map((l) => <Card key={l.id} lesson={l} />)}</ul>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
