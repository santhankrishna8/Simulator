"use client";

import { useRef } from "react";
import { useStore } from "@/store";
import { turnKnob } from "./inputKeys";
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

/* ---------- KY-040 rotary encoder ---------- */

const KNOB = { x: 66, y: 16 };
const CLICK_DEG = 18;

export function RotaryGfx({ part }: GProps) {
  const turns = Number(part.props.turns ?? 0);
  const pushed = useStore((s) => s.pressed.has(part.id));
  /** While dragging: the last pointer angle, and degrees turned but not yet a whole click. */
  const turning = useRef({ at: 0, spare: 0 });
  const grip = usePushOrDrag(part.id, (px, py, first) => {
    const dx = px - KNOB.x, dy = py - KNOB.y;
    if (first) turning.current = { at: NaN, spare: 0 };
    const t = turning.current;
    if (Math.hypot(dx, dy) < 5) return void (t.at = NaN); // too near the middle to tell an angle
    const at = (Math.atan2(dy, dx) * 180) / Math.PI;
    if (Number.isNaN(t.at)) return void (t.at = at);
    t.spare += ((at - t.at + 540) % 360) - 180;
    t.at = at;
    const clicks = Math.trunc(t.spare / CLICK_DEG);
    t.spare -= clicks * CLICK_DEG;
    turnKnob(part.id, clicks);
  });
  const arrow = (x: number, by: number, label: string, d: string) => (
    <g className="hit-control" role="button" aria-label={label} onPointerDown={(e) => e.stopPropagation()} onClick={() => turnKnob(part.id, by)}>
      <circle cx={x} cy={52} r={9} fill="#2f353c" stroke="#7f8890" strokeWidth={0.8} />
      <path d={d} fill="none" stroke="#fff" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
    </g>
  );
  return (
    <g>
      {[0, 10, 20, 30, 40].map((py) => <Lead key={py} d={`M0 ${py} H12`} />)}
      <rect x={7} y={-21} width={104} height={84} rx={3} fill="#1c1f24" />
      <rect x={7} y={-21} width={104} height={84} rx={3} fill="url(#g-shade-v)" opacity={0.35} />
      {[[104, -14], [14, 56]].map(([hx, hy]) => <circle key={hx} cx={hx} cy={hy} r={3.4} fill="#cfd5da" stroke="#0e1013" strokeWidth={0.8} />)}
      <g fontSize={5} fill="#d6dce1" fontFamily={MONO}>
        {["CLK", "DT", "SW", "+", "GND"].map((t, i) => <text key={t} x={14} y={i * 10 + 1.8}>{t}</text>)}
      </g>
      <rect x={42} y={-10} width={48} height={50} rx={3} fill="url(#g-metal)" stroke="#7d848a" strokeWidth={0.7} />
      <g className="hit-control" role="button" aria-label="Knob: drag round to turn, tap or hold to push" {...grip}>
        <circle cx={KNOB.x} cy={KNOB.y} r={27} fill="transparent" />
        <circle cx={KNOB.x + 1} cy={KNOB.y + 2} r={pushed ? 21.5 : 23} fill="#000" opacity={0.35} />
        <g transform={`rotate(${(turns * CLICK_DEG) % 360} ${KNOB.x} ${KNOB.y})`}>
          <circle cx={KNOB.x} cy={KNOB.y} r={pushed ? 20.5 : 22} fill="#33383e" stroke="#15171a" strokeWidth={2.4} strokeDasharray="2.2 1.25" />
          <circle cx={KNOB.x} cy={KNOB.y} r={pushed ? 18 : 19.4} fill="#3b4148" stroke={pushed ? "#fff" : "none"} strokeWidth={1} />
          <rect x={KNOB.x - 1.4} y={KNOB.y - 18} width={2.8} height={10} rx={1.4} fill="#f4f6f8" />
        </g>
        <circle cx={KNOB.x} cy={KNOB.y} r={19} fill="url(#g-dome)" opacity={pushed ? 0.3 : 0.6} />
      </g>
      {arrow(46, -1, "Turn one click left", "M42.6 49.4 A4.4 4.4 0 1 1 42 54 M42.2 46.4 V50 H45.8")}
      {arrow(86, 1, "Turn one click right", "M89.4 49.4 A4.4 4.4 0 1 0 90 54 M89.8 46.4 V50 H86.2")}
    </g>
  );
}

/* ---------- HC-SR501 motion sensor ---------- */

export function PirGfx({ part }: GProps) {
  const held = useStore((s) => s.pressed.has(part.id));
  const set = useStore((s) => s.setPressed);
  const moving = held || part.props.motion === "yes";
  const hold = (Math.min(300, Math.max(3, Number(part.props.hold ?? 3))) - 3) / 297;
  const rings = [15, 28, 41]; // degrees from the middle of the dome
  return (
    <g>
      {[0, 10, 20].map((x) => <Lead key={x} d={`M${x} 0 V-9`} />)}
      <rect x={-54} y={-103} width={128} height={96} rx={2} fill="#2a7a45" />
      <rect x={-54} y={-103} width={128} height={96} rx={2} fill="url(#g-shade-v)" opacity={0.35} />
      {[-46, 66].map((x) => <circle key={x} cx={x} cy={-55} r={4} fill="#dfe5e0" stroke="#174a2a" strokeWidth={0.8} />)}
      <g fontSize={5} fill="#d5ecdb" textAnchor="middle" fontFamily={MONO}>
        {["VCC", "OUT", "GND"].map((t, i) => <text key={t} x={-3 + i * 13} y={-10}>{t}</text>)}
        <text x={-43} y={-10}>{String(part.props.mode ?? "H")}</text>
        <text x={61} y={-10}>Tx</text>
      </g>
      {/* the trigger jumper and the hold-time knob are on the back of a real one */}
      <rect x={-49} y={-31} width={12} height={14} rx={1} fill="#e8b10e" />
      <rect x={54} y={-32} width={14} height={14} rx={1.5} fill="#e8742a" />
      <g transform={`rotate(${-135 + hold * 270} 61 -25)`}>
        <circle cx={61} cy={-25} r={5.4} fill="#f1efe9" />
        <rect x={60.2} y={-30} width={1.6} height={6} fill="#2b2d30" />
      </g>
      <g
        className="hit-control"
        role="button"
        aria-label="Motion sensor: hold to walk past it"
        onPointerDown={(e) => {
          e.stopPropagation();
          if (e.pointerType === "mouse" && e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          set(part.id, true);
        }}
        onPointerUp={() => set(part.id, false)}
        onPointerCancel={() => set(part.id, false)}
      >
        <rect x={-33} y={-101} width={86} height={86} rx={6} fill="#e9ebe6" stroke="#b9beb6" strokeWidth={0.8} />
        <circle cx={10} cy={-58} r={40} fill="#f7f8f4" stroke="#c6cac2" strokeWidth={0.8} />
        <g fill="none" stroke="#c9cec6" strokeWidth={0.8}>
          {rings.map((d) => <circle key={d} cx={10} cy={-58} r={d - 1} />)}
          {[0, 45, 90, 135].map((a) => <path key={a} d="M-30 -58 H50" transform={`rotate(${a} 10 -58)`} />)}
        </g>
        <circle cx={10} cy={-58} r={40} fill="url(#g-dome)" opacity={0.35} />
        {moving && (
          // someone walking past
          <g>
            <circle cx={10} cy={-58} r={40} fill="#e8742a" opacity={0.16} />
            <g fill="none" stroke="#c4501a" strokeWidth={4.4} strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 -68 L7 -53 L-1 -41 M7 -53 L15 -47 L17 -37 M9 -67 L0 -61 L-2 -54 M9 -67 L16 -60 L23 -60" />
            </g>
            <circle cx={12} cy={-77} r={5} fill="#c4501a" />
          </g>
        )}
      </g>
    </g>
  );
}

/* ---------- MPU-6050 accelerometer ---------- */

export function ImuGfx({ part }: GProps) {
  const rad = Math.PI / 180;
  const pitch = Number(part.props.pitch ?? 0) * rad, roll = Number(part.props.roll ?? 0) * rad;
  // A spirit level: its bubble floats to whichever side is highest.
  const bx = 58 - Math.sin(pitch) * 9, by = -44 - Math.sin(roll) * Math.cos(pitch) * 9;
  const over = Math.cos(roll) < 0; // upside down
  return (
    <g>
      {Array.from({ length: 8 }, (_, i) => <Lead key={i} d={`M${i * 10} 0 V-7`} />)}
      <rect x={-7} y={-68} width={84} height={63} rx={2} fill="#1f56a8" />
      <rect x={-7} y={-68} width={84} height={63} rx={2} fill="url(#g-shade-v)" opacity={0.35} />
      {[-0.5, 70.5].map((x) => <circle key={x} cx={x} cy={-61} r={3.6} fill="#dbe4f0" stroke="#143a75" strokeWidth={0.8} />)}
      <g fontSize={4} fill="#dfe8f7" textAnchor="middle" fontFamily={MONO}>
        {["VCC", "GND", "SCL", "SDA", "XDA", "XCL", "AD0", "INT"].map((t, i) => <text key={t} x={i * 10} y={-9}>{t}</text>)}
      </g>
      <rect x={18} y={-53} width={18} height={18} rx={1} fill="#1b1d20" />
      <circle cx={21} cy={-50} r={1.1} fill="#5a5f64" />
      <text x={27} y={-42} fontSize={4} fill="#c9ced2" textAnchor="middle" fontFamily={MONO}>6050</text>
      {/* which way its axes point */}
      <g stroke="#fff" strokeWidth={0.9} fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d="M1 -26 H12 M9.6 -28 L12 -26 L9.6 -24 M1 -26 V-37 M-1 -34.6 L1 -37 L3 -34.6" />
      </g>
      <g fontSize={5} fill="#fff" fontFamily={MONO}>
        <text x={13.5} y={-24.2}>X</text>
        <text x={-0.6} y={-39}>Y</text>
      </g>
      <circle cx={58} cy={-44} r={14} fill={over ? "#c98a5a" : "#b7d98a"} stroke="#e8eef6" strokeWidth={1} />
      <circle cx={58} cy={-44} r={5.6} fill="none" stroke="#2f4a1a" strokeWidth={0.7} />
      <circle cx={bx} cy={by} r={4} fill="#f8ffe9" stroke="#5f8238" strokeWidth={0.7} />
      <text x={58} y={-23} fontSize={4} fill="#dfe8f7" textAnchor="middle" fontFamily={MONO}>{over ? "UPSIDE DOWN" : "LEVEL"}</text>
    </g>
  );
}

/* ---------- Soil moisture sensor ---------- */

const DRY_SOIL = [196, 160, 118], WET_SOIL = [74, 50, 34];

export function SoilGfx({ part }: GProps) {
  const wet = Math.min(1, Math.max(0, Number(part.props.moisture ?? 0) / 100));
  const soil = `rgb(${DRY_SOIL.map((v, i) => Math.round(v + (WET_SOIL[i] - v) * wet)).join(" ")})`;
  const specks = [[-60, 186], [-46, 212], [72, 190], [88, 226], [-68, 246], [66, 262], [-50, 282], [84, 300], [-64, 328], [70, 340], [-42, 362], [58, 372], [-20, 376]];
  return (
    <g>
      {[0, 10, 20].map((x) => <Lead key={x} d={`M${x} 0 V9`} />)}
      {/* the soil it stands in */}
      <path d="M-80 170 Q-50 158 -20 164 T45 162 T100 168 V382 Q100 390 92 390 H-72 Q-80 390 -80 382 Z" fill={soil} />
      {specks.map(([x, y], i) => <circle key={y} cx={x} cy={y} r={i % 3 ? 1.6 : 2.4} fill={i % 2 ? "#fff" : "#000"} opacity={0.16} />)}
      {/* one blade: electronics above the line, sealed copper below */}
      <path d="M-35 14 Q-35 8 -29 8 H49 Q55 8 55 14 V346 L10 378 L-35 346 Z" fill="#17191c" stroke="#33383d" strokeWidth={0.8} />
      <path d="M-35 14 Q-35 8 -29 8 H49 Q55 8 55 14 V150 H-35 Z" fill="url(#g-shade-v)" opacity={0.3} />
      <rect x={-8} y={9} width={36} height={16} rx={1.5} fill="#e9ebe6" />
      <g fontSize={5} fill="#d6dce1" textAnchor="middle" fontFamily={MONO}>
        {["GND", "VCC", "AOUT"].map((t, i) => <text key={t} x={-5 + i * 15} y={33}>{t}</text>)}
      </g>
      <rect x={-2} y={52} width={24} height={18} rx={1} fill="#2b2f34" />
      <text x={10} y={63} fontSize={5} fill="#c9ced2" textAnchor="middle" fontFamily={MONO}>TLC555</text>
      {[[-22, 50], [-22, 62], [36, 50], [36, 62], [-22, 84], [36, 84]].map(([x, y]) => <rect key={`${x}${y}`} x={x} y={y} width={9} height={5} rx={0.8} fill="#b8a888" stroke="#d8dcdf" strokeWidth={0.8} />)}
      <text x={10} y={112} fontSize={6} fill="#d6dce1" textAnchor="middle">Capacitive soil</text>
      <text x={10} y={121} fontSize={6} fill="#d6dce1" textAnchor="middle">moisture sensor</text>
      <path d="M-35 150 H55" stroke="#f1f1ee" strokeWidth={1.4} />
      <path d="M-26 166 H46 V340 L10 366 L-26 340 Z" fill="none" stroke="#3b424a" strokeWidth={1.4} />
      <path d="M-12 178 H32 V332 L10 348 L-12 332 Z" fill="#23272c" stroke="#3b424a" strokeWidth={1} />
    </g>
  );
}
