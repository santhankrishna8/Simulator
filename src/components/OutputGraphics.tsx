"use client";

/** Drawings of the output parts whose devices are in sim/outputs.ts. 10 units are 0.1 inch. */
import { LED_COLORS } from "@/sim/catalog";
import type { PartLive } from "@/sim/engine";
import type { Part } from "@/sim/model";

const MONO = "var(--font-mono)";

function Lead({ d }: { d: string }) {
  return (
    <>
      <path d={d} fill="none" stroke="#8b9095" strokeWidth={1.7} strokeLinecap="round" />
      <path d={d} fill="none" stroke="#b4b8bc" strokeWidth={1} strokeLinecap="round" />
    </>
  );
}

const CABLE = ["#e8742a", "#e8b10e", "#e77fb0", "#2f6fd6", "#d63a2f"];

export function StepperGfx({ live }: { live?: PartLive }) {
  const ch = live?.channels ?? {};
  return (
    <g>
      {[0, 10, 20, 30, 50, 60].map((x) => <Lead key={x} d={`M${x} 0 V-10`} />)}

      {/* driver board */}
      <rect x={-38} y={-136} width={136} height={130} rx={4} fill="#1d6b45" />
      <rect x={-38} y={-136} width={136} height={130} rx={4} fill="url(#g-shade-v)" opacity={0.35} />
      {[[-31, -129], [91, -129], [-31, -13], [91, -13]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r={3.6} fill="#e9ecee" stroke="#c9a227" strokeWidth={1.4} />)}
      {/* cable to the motor, then its socket */}
      {CABLE.map((c, i) => (
        <path key={c} d={`M${18 + i * 6} -122 C${18 + i * 6} -146 ${24 + i * 3} -138 ${24 + i * 3} -160`} fill="none" stroke={c} strokeWidth={2.4} />
      ))}
      <rect x={10} y={-128} width={40} height={13} rx={1.5} fill="#f1efe8" stroke="#c9c5b8" strokeWidth={0.7} />
      {/* ULN2003 */}
      <rect x={-12} y={-98} width={84} height={26} rx={1.5} fill="#1c1e20" />
      {Array.from({ length: 8 }, (_, i) => [
        <rect key={`t${i}`} x={-6 + i * 10} y={-102} width={3} height={4} fill="#b4b8bc" />,
        <rect key={`b${i}`} x={-6 + i * 10} y={-72} width={3} height={4} fill="#b4b8bc" />,
      ])}
      <path d="M-12 -88.5 a3.5 3.5 0 0 1 0 7" fill="#0b0c0d" />
      <text x={30} y={-82} fontSize={8} fill="#c9ced2" textAnchor="middle" fontFamily={MONO}>ULN2003AN</text>
      {/* one light for each coil */}
      {["in1", "in2", "in3", "in4"].map((k, i) => {
        const x = -15 + i * 18, v = ch[k] ?? 0;
        return (
          <g key={k}>
            {v > 0.03 && <circle cx={x} cy={-50} r={12} fill="#ff3b30" opacity={v * 0.4} />}
            <circle cx={x} cy={-50} r={5.4} fill="#7c1d1a" />
            <circle cx={x} cy={-50} r={5.4} fill="#ff5a4d" opacity={v} />
            <circle cx={x} cy={-50} r={5.4} fill="url(#g-dome)" />
            <text x={x} y={-36} fontSize={6} fill="#dff0e6" textAnchor="middle" fontFamily={MONO}>{"ABCD"[i]}</text>
          </g>
        );
      })}
      <rect x={-5} y={-17} width={40} height={8} rx={1} fill="#16181a" />
      <rect x={45} y={-17} width={20} height={8} rx={1} fill="#16181a" />
      <g fontSize={6} fill="#dff0e6" textAnchor="middle" fontFamily={MONO}>
        {[1, 2, 3, 4].map((n, i) => <text key={n} x={i * 10} y={-20}>{n}</text>)}
        <text x={-17} y={-20}>IN</text>
        <text x={50} y={-20}>−</text>
        <text x={60} y={-20}>+</text>
        <text x={79} y={-20}>5 V</text>
      </g>

      {/* motor, seen from the shaft */}
      <rect x={-37} y={-228} width={134} height={14} rx={7} fill="url(#g-metal)" stroke="#767d83" strokeWidth={0.7} />
      {[-30, 90].map((x) => <circle key={x} cx={x} cy={-221} r={3.6} fill="#3a3f44" />)}
      <rect x={5} y={-176} width={50} height={18} rx={2} fill="#3d7ccc" />
      <circle cx={30} cy={-221} r={52} fill="url(#g-metal)" stroke="#767d83" strokeWidth={0.8} />
      <circle cx={30} cy={-221} r={46} fill="none" stroke="#fff" strokeOpacity={0.5} strokeWidth={0.8} />
      <text x={30} y={-184} fontSize={6} fill="#5d646a" textAnchor="middle" fontFamily={MONO}>28BYJ-48 5V DC</text>
      <circle cx={30} cy={-232} r={17} fill="#c3c8cc" stroke="#8e959b" strokeWidth={0.8} />
      {/* the shaft, wearing a pointer so its turning can be seen */}
      <g transform={`rotate(${live?.deg ?? 0} 30 -232)`}>
        <path d="M26 -228 L28.4 -270 L30 -274 L31.6 -270 L34 -228 Z" fill="#d6342b" stroke="#8e1d17" strokeWidth={0.6} />
        <circle cx={30} cy={-232} r={9.5} fill="#d8b04a" stroke="#8d6c1e" strokeWidth={0.8} />
        <path d="M24 -239.4 V-224.6 M36 -239.4 V-224.6" stroke="#8d6c1e" strokeWidth={1} />
      </g>
    </g>
  );
}

/** Which way a shaft is turning, for when it is too fast to see. */
export function TurnArrow({ x, y, r, rpm }: { x: number; y: number; r: number; rpm: number }) {
  if (Math.abs(rpm) < 60) return null;
  const a = r * Math.SQRT1_2;
  return (
    <g transform={`translate(${x} ${y}) scale(${rpm > 0 ? 1 : -1} 1)`} fill="none" strokeLinecap="round" strokeLinejoin="round">
      {[["#fff", 6], ["#0a4f58", 3]].map(([c, w]) => (
        <path key={c} d={`M${-a} ${-a} A${r} ${r} 0 0 1 ${a} ${-a} M${a - 8.5} ${-a - 1} L${a} ${-a} L${a + 1} ${-a - 8.5}`} stroke={String(c)} strokeWidth={Number(w)} />
      ))}
    </g>
  );
}

export function L293dGfx() {
  return (
    <g>
      {Array.from({ length: 8 }, (_, i) => (
        <g key={i}>
          <rect x={i * 10 - 1.5} y={-31} width={3} height={7} fill="url(#g-metal-h)" />
          <rect x={i * 10 - 1.5} y={-6} width={3} height={7} fill="url(#g-metal-h)" />
        </g>
      ))}
      <rect x={-6} y={-26} width={82} height={22} rx={1.5} fill="#232528" />
      <rect x={-6} y={-26} width={82} height={22} rx={1.5} fill="url(#g-shade-v)" opacity={0.3} />
      <path d="M-6 -18.5 A3.5 3.5 0 0 1 -6 -11.5" fill="#0d0e0f" />
      <circle cx={0} cy={-8.5} r={1.3} fill="#5a5f64" />
      <text x={37} y={-12} fontSize={8} fill="#c9ced2" textAnchor="middle" fontFamily={MONO}>L293D</text>
    </g>
  );
}

const EIGHT = [0, 1, 2, 3, 4, 5, 6, 7];

export function MatrixGfx({ live }: { live?: PartLive }) {
  const m = live?.matrix;
  // Eyes see dim light as brighter than the numbers say, so lift low values.
  const glow = m ? 0.45 + 0.55 * Math.pow(m.level, 0.45) : 0;
  return (
    <g>
      {[0, 10, 20, 30, 40, 60].map((x) => <Lead key={x} d={`M${x} 0 V-10`} />)}
      <rect x={-37} y={-198} width={134} height={192} rx={3} fill="#b3262d" />
      <rect x={-37} y={-198} width={134} height={192} rx={3} fill="url(#g-shade-v)" opacity={0.3} />
      {[[-31, -13], [91, -13]].map(([x, y]) => <circle key={x} cx={x} cy={y} r={3.4} fill="#e9ecee" stroke="#c9a227" strokeWidth={1.2} />)}
      <rect x={-20} y={-56} width={100} height={24} rx={1.5} fill="#1c1e20" />
      <text x={30} y={-41} fontSize={8} fill="#c9ced2" textAnchor="middle" fontFamily={MONO}>MAX7219</text>
      {Array.from({ length: 10 }, (_, i) => [
        <rect key={`t${i}`} x={-16.5 + i * 10} y={-60} width={3} height={4} fill="#b4b8bc" />,
        <rect key={`b${i}`} x={-16.5 + i * 10} y={-32} width={3} height={4} fill="#b4b8bc" />,
      ])}
      <g fontSize={4.4} fill="#fbe9e9" textAnchor="middle" fontFamily={MONO}>
        {["VCC", "GND", "DIN", "CS", "CLK"].map((t, i) => <text key={t} x={i * 10} y={-14}>{t}</text>)}
        <text x={61} y={-14}>DOUT</text>
      </g>
      <rect x={-33} y={-194} width={126} height={126} rx={2} fill="#1a1b1d" />
      {EIGHT.map((r) => EIGHT.map((c) => {
        const on = !!m && !!(m.rows[r] & (0x80 >> c));
        const x = -25 + c * 15.7, y = -186 + r * 15.7;
        return (
          <g key={`${r}${c}`}>
            {on && <circle cx={x} cy={y} r={9} fill="#ff3b30" opacity={0.3 * glow} />}
            <circle cx={x} cy={y} r={6} fill="#4a2c2c" />
            {on && <circle cx={x} cy={y} r={6} fill="#ff4a3d" opacity={glow} />}
            {on && <circle cx={x} cy={y} r={3} fill="#ffb3a8" opacity={glow * 0.8} />}
          </g>
        );
      }))}
    </g>
  );
}

export function BarGraphGfx({ part, live }: { part: Part; live?: PartLive }) {
  const spec = LED_COLORS[String(part.props.color)] ?? LED_COLORS.red;
  return (
    <g>
      {Array.from({ length: 10 }, (_, i) => (
        <g key={i}>
          <rect x={i * 10 - 1.5} y={-31} width={3} height={5} fill="url(#g-metal-h)" />
          <rect x={i * 10 - 1.5} y={-4} width={3} height={5} fill="url(#g-metal-h)" />
        </g>
      ))}
      <rect x={-6} y={-27} width={102} height={24} rx={1.5} fill="#26282b" />
      <rect x={-6} y={-27} width={102} height={24} rx={1.5} fill="url(#g-shade-v)" opacity={0.3} />
      {Array.from({ length: 10 }, (_, i) => {
        const v = live?.channels?.[String(i + 1)] ?? 0;
        return (
          <g key={i}>
            {v > 0.03 && <rect x={i * 10 - 5.6} y={-26.6} width={11.2} height={23.2} rx={3} fill={spec.lit} opacity={v * 0.3} />}
            <rect x={i * 10 - 3.4} y={-23} width={6.8} height={16} rx={0.8} fill={spec.body} opacity={0.35} />
            {v > 0.03 && <rect x={i * 10 - 3.4} y={-23} width={6.8} height={16} rx={0.8} fill={spec.lit} opacity={0.35 + v * 0.65} />}
          </g>
        );
      })}
    </g>
  );
}
