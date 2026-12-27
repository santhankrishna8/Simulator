"use client";

import { useEffect, useState } from "react";
import { CHALLENGES, challengeById } from "@/challenges";
import type { Ctx } from "@/lessons/types";
import { buildNets } from "@/lessons/nets";
import { useStore } from "@/store";
import { Tick } from "./LessonCard";
import Rich from "./Rich";

/** An open task: what it has to do, whether it does, and hints for those who ask. */
export default function ChallengeCard({ id }: { id: string }) {
  const result = useStore((s) => s.stepResult);
  const complete = useStore((s) => s.stepComplete);
  const done = useStore((s) => s.lessonDone);
  const { exitLesson, lessonShowMe, startLesson, openLibrary } = useStore.getState();
  const [hints, setHints] = useState(0);
  const [answered, setAnswered] = useState(false);
  // The answer replaces the bench, so it asks twice. The question goes away by itself.
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    if (!confirm) return;
    const timer = setTimeout(() => setConfirm(false), 4000);
    return () => clearTimeout(timer);
  }, [confirm]);

  const c = challengeById(id);
  if (!c) return null;
  const solved = (x: string) => !!done[x]?.length;
  // The next one along that is still to do, starting again from the top.
  const at = CHALLENGES.indexOf(c);
  const next = [...CHALLENGES.slice(at + 1), ...CHALLENGES.slice(0, at)].find((x) => !solved(x.id));

  const after = (() => {
    if (!complete || typeof c.after === "string") return c.after as string;
    const st = useStore.getState();
    const ctx: Ctx = { doc: st.doc, nets: buildNets(st.doc), snap: st.snapshot, code: st.code, build: st.build, builtCode: st.builtCode, serial: st.serial, running: st.running, trace: st.trace };
    return c.after(ctx);
  })();

  return (
    <section className="lesson" aria-label={`Challenge: ${c.title}`}>
      <header className="lesson-head">
        <div>
          <p className="lesson-kicker">Challenge · {c.track === "arduino" ? "Arduino" : "Circuits"} · {c.difficulty}</p>
          <h2>{c.title}</h2>
        </div>
        <button type="button" className="btn is-ghost" onClick={exitLesson} aria-label="Leave the challenge">Leave</button>
      </header>

      <div className="lesson-body">
        <Rich text={c.task} />

        <ul className="goals" aria-label="Goals">
          {c.goals.map((g, i) => {
            const ok = complete || !!result?.passed[i];
            return (
              <li key={i} className={ok ? "is-on" : ""}>
                <Tick on={ok} />
                <span>{g.label}<span className="sr-only">{ok ? " (done)" : " (to do)"}</span></span>
              </li>
            );
          })}
        </ul>

        <div role="status" aria-live="polite" className="challenge-news">
          {complete ? (
            <div className="lesson-win">
              <b>Challenge solved</b>
              <Rich text={after} />
            </div>
          ) : answered ? (
            <p className="lesson-lead">One possible answer is on your bench. Press Run and try it out. Undo brings your own work back.</p>
          ) : null}
        </div>

        {!complete && hints > 0 && (
          <div className="lesson-hint" role="status">
            {c.hints.slice(0, hints).map((h, i) => (
              <div key={i}><b>Hint {i + 1} of {c.hints.length}</b><Rich text={h} /></div>
            ))}
          </div>
        )}

        <div className="lesson-actions">
          {complete ? (
            <>
              {next && <button type="button" className="btn is-primary" onClick={() => startLesson(next.id)}>Next: {next.title}</button>}
              <button type="button" className="btn" onClick={() => openLibrary(true, "challenges")}>All challenges</button>
            </>
          ) : (
            <>
              {hints < c.hints.length && (
                <button type="button" className="btn" onClick={() => setHints(hints + 1)}>{hints ? "Another hint" : "Hint"}</button>
              )}
              <button
                type="button"
                className={`btn${confirm ? " is-warn" : " is-ghost"}`}
                onClick={() => {
                  if (confirm) {
                    lessonShowMe();
                    setAnswered(true);
                  }
                  setConfirm(!confirm);
                }}
              >
                {confirm ? "Replace my bench?" : "Show an answer"}
              </button>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
