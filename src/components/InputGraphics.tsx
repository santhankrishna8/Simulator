"use client";

import { useStore } from "@/store";
import { Lead, type GProps } from "./PartGraphics";
import { usePushOrDrag } from "./usePushOrDrag";

const MONO = "var(--font-mono)";

/* ---------- KY-023 joystick ---------- */

/** Middle of the stick, and how far its cap travels, in drawing units. */
const JOY = { x: 84, y: 20, travel: 17 };

export function JoystickGfx({ part }: GProps) {
  const x = Number(part.props.x ?? 0), y = Number(part.props.y ?? 0);
  const pushed = useStore((s) => s.pressed.has(part.id));
  const setProp = useStore((s) => s.setProp);
  const tilt = (tx: number, ty: number) => {
    setProp(part.id, "x", tx, false);
    setProp(part.id, "y", ty, false);
  };
  const grip = usePushOrDrag(
    part.id,
    (px, py) => {
      // The cap follows the pointer until the stick reaches the edge of its round opening.
      const dx = (px - JOY.x) / JOY.travel, dy = (py - JOY.y) / JOY.travel;
      const far = Math.max(1, Math.hypot(dx, dy));
      tilt(Math.round((dx / far) * 100), Math.round((dy / far) * 100));
    },
    () => tilt(0, 0),
  );
  const cx = JOY.x + (x / 100) * JOY.travel, cy = JOY.y + (y / 100) * JOY.travel;
  return (
    <g>
      {[0, 10, 20, 30, 40].map((py) => <Lead key={py} d={`M0 ${py} H12`} />)}
      <rect x={7} y={-31} width={134} height={102} rx={3} fill="#1c1f24" />
      <rect x={7} y={-31} width={134} height={102} rx={3} fill="url(#g-shade-v)" opacity={0.35} />
      {[[14, -24], [134, -24], [14, 64], [134, 64]].map(([hx, hy]) => <circle key={`${hx}${hy}`} cx={hx} cy={hy} r={3.4} fill="#cfd5da" stroke="#0e1013" strokeWidth={0.8} />)}
      <g fontSize={5} fill="#d6dce1" fontFamily={MONO}>
        {["GND", "+5V", "VRx", "VRy", "SW"].map((t, i) => <text key={t} x={14} y={i * 10 + 1.8}>{t}</text>)}
      </g>
      {/* the two potentiometers sit on the sides of the metal frame */}
      <rect x={120} y={2} width={13} height={36} rx={2} fill="#2f7d4a" />
      <rect x={66} y={55} width={36} height={12} rx={2} fill="#2f7d4a" />
      <rect x={48} y={-16} width={72} height={72} rx={5} fill="url(#g-metal)" stroke="#7d848a" strokeWidth={0.7} />
      <circle cx={JOY.x} cy={JOY.y} r={31} fill="#0c0d0f" />
      <g className="hit-control" role="button" aria-label="Joystick: drag to tilt, tap or hold to push" {...grip}>
        <circle cx={JOY.x} cy={JOY.y} r={36} fill="transparent" />
        <line x1={JOY.x} y1={JOY.y} x2={cx} y2={cy} stroke="#3b4046" strokeWidth={15} strokeLinecap="round" />
        <circle cx={cx + 1.5} cy={cy + 2.5} r={pushed ? 24 : 26} fill="#000" opacity={0.35} />
        <circle cx={cx} cy={cy} r={pushed ? 24 : 26} fill="#2b2f34" stroke={pushed ? "#fff" : "#0c0d0f"} strokeWidth={1} />
        <circle cx={cx} cy={cy} r={pushed ? 24 : 26} fill="url(#g-dome)" opacity={pushed ? 0.35 : 0.75} />
        <circle cx={cx} cy={cy} r={16} fill="none" stroke="#50565d" strokeWidth={1.4} />
      </g>
    </g>
  );
}
