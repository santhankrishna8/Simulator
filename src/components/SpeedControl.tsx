"use client";

import { PACES, paceName } from "@/sim/pace";
import { useStore } from "@/store";
import "./speed.css";

export function Clock() {
  const t = useStore((s) => s.snapshot?.time ?? 0);
  const speed = useStore((s) => s.speed);
  const pace = useStore((s) => s.pace);
  const running = useStore((s) => s.running);
  // Down to the millisecond when they pass slowly enough to follow, or stand still.
  const fine = pace !== 1 || (!running && t > 0);
  const digits = fine ? 3 : 1;
  const scale = 10 ** digits;
  const total = Math.round(t * scale) / scale; // rounded first, so 59.99 becomes 01:00.0
  const m = Math.floor(total / 60);
  const s = (total % 60).toFixed(digits).padStart(digits + 3, "0");
  return (
    <span className="clock" aria-label="Simulated time">
      {pace !== 1 && <em className="clock-pace" title="Slow motion">{paceName(pace)}</em>}
      {running && speed < 0.9 && <em title="Your device cannot keep up, so simulated time runs slower than it should.">{Math.round(speed * pace * 100)}% speed</em>}
      {String(m).padStart(2, "0")}:{s}
    </span>
  );
}

/** Slow motion, and moving on by a millisecond at a time while paused. */
export default function SpeedControl() {
  const pace = useStore((s) => s.pace);
  const running = useStore((s) => s.running);
  const { setPace, stepOnce, say } = useStore.getState();
  return (
    <div className="pace" role="group" aria-label="Time">
      <select
        value={pace}
        aria-label="Simulation speed"
        title="Slow motion shows things that are too quick to see. There is no sound in slow motion."
        onChange={(e) => {
          const next = Number(e.target.value);
          setPace(next);
          if (next !== 1 && pace === 1) say("Slow motion is on. There is no sound until you go back to full speed.");
        }}
      >
        {PACES.map((p) => <option key={p} value={p}>{paceName(p)}</option>)}
      </select>
      <button type="button" onClick={stepOnce} disabled={running} title={running ? "Pause first, then step one millisecond at a time" : "Move on by one millisecond"} aria-label="Step one millisecond">
        +1 ms
      </button>
      <Clock />
    </div>
  );
}
