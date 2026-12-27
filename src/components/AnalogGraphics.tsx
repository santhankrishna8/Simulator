import { logicSpec } from "@/sim/analog/logic";
import { zenerSpec } from "@/sim/analog/zener";
import { formatSI } from "@/sim/catalog";
import type { PartLive } from "@/sim/engine";
import type { Part } from "@/sim/model";

/** Drawings of the parts in src/sim/analog, in the units of PartGraphics (10 per 0.1 inch). */

interface GProps {
  part: Part;
  live?: PartLive;
}

const MONO = "var(--font-mono)";

function Lead({ d }: { d: string }) {
  return (
    <>
      <path d={d} fill="none" stroke="#8b9095" strokeWidth={1.7} strokeLinecap="round" />
      <path d={d} fill="none" stroke="#b4b8bc" strokeWidth={1} strokeLinecap="round" />
    </>
  );
}

function Zener({ part, live }: GProps) {
  const burned = live?.burned;
  const hot = !burned && (live?.p ?? 0) > 1;
  return (
    <g>
      <Lead d="M0 0 H40" />
      <rect x={11} y={-3.8} width={18} height={7.6} rx={2.4} fill={burned ? "#2b2320" : "#c8693c"} />
      <rect x={24.2} y={-3.8} width={2.6} height={7.6} fill="#17181a" />
      <rect x={11} y={-3.8} width={18} height={7.6} rx={2.4} fill="url(#g-shade-v)" />
      <text x={17.8} y={1.5} fontSize={4.2} fontWeight={600} textAnchor="middle" fill="#fff" fontFamily={MONO}>{zenerSpec(part.props.volts).v}</text>
      {hot && <rect x={11} y={-3.8} width={18} height={7.6} rx={2.4} fill="#ff5a1f" opacity={0.45} className="pulse" />}
      {burned && <path d="M15 -3 l3 2 l-2 2 l4 2" stroke="#8a7567" strokeWidth={0.6} fill="none" />}
    </g>
  );
}

function Inductor({ part, live }: GProps) {
  const burned = live?.burned;
  return (
    <g>
      <Lead d="M0 0 V-10" />
      <Lead d="M20 0 V-10" />
      <rect x={-9} y={-47} width={38} height={38} rx={3} fill="#2a2c2f" />
      {[-41, -36, -31, -26, -21, -16].map((y) => (
        <path key={y} d={`M-9 ${y} H29`} stroke={burned ? "#4b3a30" : "#c47a3a"} strokeWidth={4} />
      ))}
      {!burned && [-41, -36, -31, -26, -21, -16].map((y) => <path key={y} d={`M-9 ${y - 1} H29`} stroke="#eab27c" strokeWidth={0.7} />)}
      <rect x={-10} y={-49} width={40} height={6} rx={2.4} fill="#34373b" />
      <rect x={-10} y={-13} width={40} height={4.5} rx={2} fill="#34373b" />
      <rect x={-10} y={-49} width={40} height={40.5} rx={2.4} fill="url(#g-shade-h)" />
      <rect x={-4} y={-33.5} width={28} height={9} rx={1} fill="#1b1d20" />
      <text x={10} y={-27} fontSize={5.6} textAnchor="middle" fill="#e6eaed" fontFamily={MONO}>{formatSI(Number(part.props.henries), "H").replace(" ", "")}</text>
    </g>
  );
}

/** A TO-220 package: metal tab with its hole, black body, three legs. */
function To220({ live, name, legs, hotAt, sink }: { live?: PartLive; name: string; legs: string[]; hotAt: number; sink?: boolean }) {
  const burned = live?.burned;
  const hot = !burned && (live?.p ?? 0) > hotAt;
  return (
    <g>
      {[0, 10, 20].map((x) => <Lead key={x} d={`M${x} 0 V-18`} />)}
      {sink && [-14, -7, 0, 7, 14, 21, 28].map((x) => <rect key={x} x={x} y={-79} width={4.5} height={34} rx={1} fill="#3a3f44" />)}
      {sink && <rect x={-14} y={-60} width={46.5} height={12} fill="#2c3034" />}
      <path d="M-10 -40 V-76 a2 2 0 0 1 2 -2 H28 a2 2 0 0 1 2 2 V-40 Z" fill="url(#g-metal)" />
      <circle cx={10} cy={-67} r={6} fill="#5d646a" />
      <circle cx={10} cy={-67} r={4.8} fill="var(--mat)" opacity={0.85} />
      <rect x={-10} y={-54} width={40} height={36} rx={1.5} fill={burned ? "#39332e" : "#1f2123"} />
      <rect x={-10} y={-54} width={40} height={36} rx={1.5} fill="url(#g-shade-h)" opacity={0.5} />
      <text x={10} y={-36} fontSize={7} textAnchor="middle" fill="#d3d8dc" fontFamily={MONO}>{name}</text>
      {legs.map((t, i) => (
        <text key={t} x={i * 10} y={-21} fontSize={3.8} textAnchor="middle" fill="#9aa1a7" fontFamily={MONO}>{t}</text>
      ))}
      {hot && <rect x={-10} y={-54} width={40} height={36} rx={1.5} fill="#ff5a1f" opacity={0.4} className="pulse" />}
      {burned && <path d="M0 -52 l4 7 l-4 5 l7 4 M22 -50 l-3 7 l3 4" stroke="#8a8f94" strokeWidth={0.9} fill="none" />}
    </g>
  );
}

/** A plastic chip across the breadboard's gap, with `half` pins on each side. */
function Dip({ half, name, live, under }: { half: number; name: string; live?: PartLive; under?: string }) {
  const w = (half - 1) * 10 + 12, burned = live?.burned;
  return (
    <g>
      {Array.from({ length: half }, (_, i) => (
        <g key={i}>
          <rect x={i * 10 - 1.5} y={-31} width={3} height={7} fill="url(#g-metal-h)" />
          <rect x={i * 10 - 1.5} y={-6} width={3} height={7} fill="url(#g-metal-h)" />
        </g>
      ))}
      <rect x={-6} y={-26} width={w} height={22} rx={1.5} fill={burned ? "#3d3630" : "#232528"} />
      <rect x={-6} y={-26} width={w} height={22} rx={1.5} fill="url(#g-shade-v)" opacity={0.3} />
      <path d="M-6 -18.5 A3.5 3.5 0 0 1 -6 -11.5" fill="#0d0e0f" />
      <circle cx={0} cy={-8.5} r={1.3} fill="#5a5f64" />
      <text x={w / 2 - 5} y={under ? -15 : -12.6} fontSize={half > 4 ? 8 : 6} fill="#c9ced2" textAnchor="middle" fontFamily={MONO}>{name}</text>
      {under && <text x={w / 2 - 5} y={-8} fontSize={4.6} fill="#9aa1a7" textAnchor="middle" fontFamily={MONO}>{under}</text>}
      {burned && <path d={`M${w / 2 - 12} -25 l4 6 l-3 4 l6 5`} stroke="#9a8f85" strokeWidth={0.9} fill="none" />}
    </g>
  );
}

export function AnalogGraphic({ part, live }: GProps) {
  switch (part.type) {
    case "zener": return <Zener part={part} live={live} />;
    case "inductor": return <Inductor part={part} live={live} />;
    case "nmos": return <To220 live={live} name="IRLZ44N" legs={["G", "D", "S"]} hotAt={2} />;
    case "regulator": return <To220 live={live} name="L7805CV" legs={["IN", "GND", "OUT"]} hotAt={part.props.sink === "yes" ? 4 : 1.6} sink={part.props.sink === "yes"} />;
    case "opamp": return <Dip half={4} name="MCP6002" live={live} />;
    case "ne555": return <Dip half={4} name="NE555P" live={live} />;
    case "logic": return <Dip half={7} name={logicSpec(part.props.fn).chip} live={live} under={`4 × ${logicSpec(part.props.fn).name}`} />;
    default: return null;
  }
}
