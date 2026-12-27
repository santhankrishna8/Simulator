"use client";

import type { ReactNode } from "react";
import type { Part } from "@/sim/model";
import { useStore } from "@/store";
import { turnKnob } from "./inputKeys";

/** Presses a part for as long as the button is held, by pointer or keyboard. */
function HoldButton({ id, children }: { id: string; children: ReactNode }) {
  const down = useStore((s) => s.pressed.has(id));
  const set = useStore((s) => s.setPressed);
  const isKey = (e: React.KeyboardEvent) => e.key === " " || e.key === "Enter";
  return (
    <button
      type="button"
      className={down ? "btn is-primary" : "btn"}
      onPointerDown={(e) => {
        if (e.pointerType === "mouse" && e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        set(id, true);
      }}
      onPointerUp={() => set(id, false)}
      onPointerCancel={() => set(id, false)}
      onKeyDown={(e) => {
        if (!isKey(e)) return;
        e.preventDefault();
        if (!e.repeat) set(id, true);
      }}
      onKeyUp={(e) => isKey(e) && set(id, false)}
      onBlur={() => set(id, false)}
      onContextMenu={(e) => e.preventDefault()} // a long press on a touch screen
    >
      {children}
    </button>
  );
}

/** Buttons for working a part that is moved by hand, for anyone not using the pointer on the bench. */
export default function InputControls({ part }: { part: Part }) {
  const setProp = useStore((s) => s.setProp);
  if (part.type === "joystick") {
    return (
      <div className="field">
        <span className="label">Work the stick</span>
        <div className="chips">
          <HoldButton id={part.id}>Push the stick</HoldButton>
          <button type="button" className="btn" disabled={!Number(part.props.x) && !Number(part.props.y)} onClick={() => { setProp(part.id, "x", 0, false); setProp(part.id, "y", 0, false); }}>
            Let go
          </button>
        </div>
        <p className="muted">Or drag it on the bench. With the bench focused, <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> tilt it and <kbd>Space</kbd> pushes it.</p>
      </div>
    );
  }
  if (part.type === "rotary") {
    return (
      <div className="field">
        <span className="label">Work the knob</span>
        <div className="chips">
          <button type="button" className="btn" onClick={() => turnKnob(part.id, -1)}>↺ Turn left</button>
          <button type="button" className="btn" onClick={() => turnKnob(part.id, 1)}>↻ Turn right</button>
          <HoldButton id={part.id}>Push the knob</HoldButton>
        </div>
        <p className="muted">Or drag round it on the bench. With the bench focused, <kbd>A</kbd> and <kbd>D</kbd> turn it and <kbd>Space</kbd> pushes it.</p>
      </div>
    );
  }
  if (part.type === "pir") {
    return (
      <div className="field">
        <span className="label">Try it</span>
        <div className="chips">
          <HoldButton id={part.id}>Walk past</HoldButton>
        </div>
        <p className="muted">Hold it, or hold the white dome on the bench. With the bench focused, <kbd>Space</kbd> does the same.</p>
      </div>
    );
  }
  return null;
}
