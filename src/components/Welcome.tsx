"use client";

import { useEffect, useRef, useState } from "react";
import { useStore } from "@/store";
import { useModal } from "./useModal";

const KEY = "simulator.welcomed.v1";

/** Shown once, to someone who has never been here, so they know where to begin. */
export default function Welcome() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const close = () => {
    try {
      localStorage.setItem(KEY, "1");
    } catch {
      /* storage unavailable: it will simply show again next time */
    }
    setOpen(false);
  };
  useModal(ref, open, close);

  useEffect(() => {
    let seen = false;
    try {
      seen = localStorage.getItem(KEY) === "1";
    } catch {
      seen = true; // cannot remember a choice, so do not nag
    }
    // Someone opening a shared link wants that circuit, not a greeting.
    const sharing = window.location.hash.startsWith("#share=");
    const st = useStore.getState();
    const hasHistory = Object.keys(st.lessonDone).length > 0 || !!st.lesson;
    if (!seen && !sharing && !hasHistory) {
      const id = setTimeout(() => setOpen(true), 400);
      return () => clearTimeout(id);
    }
  }, []);

  if (!open) return null;
  return (
    <div className="modal-back" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div className="modal modal-small" role="dialog" aria-modal="true" aria-labelledby="welcome-title" ref={ref}>
        <header>
          <div>
            <h2 id="welcome-title">Welcome to the bench</h2>
            <p>Build circuits with real parts, run Arduino sketches, and see the voltage, current and mistakes as they happen. Nothing here can break.</p>
          </div>
        </header>
        <div className="modal-body share-body">
          <button
            type="button"
            className="teaser-card"
            onClick={() => {
              close();
              useStore.getState().startLesson("first-circuit");
            }}
          >
            <b>Start with a lesson</b>
            <span>Light an LED in six short steps. The bench checks your wiring as you go.</span>
          </button>
          <button
            type="button"
            className="teaser-card plain"
            onClick={() => {
              close();
              useStore.getState().openLibrary(true);
            }}
          >
            <b>Choose a lesson</b>
            <span>Twenty-two lessons, from a first LED to an OLED screen.</span>
          </button>
          <button type="button" className="link" onClick={close}>Just let me explore</button>
        </div>
      </div>
    </div>
  );
}
