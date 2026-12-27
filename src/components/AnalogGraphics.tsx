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

export function AnalogGraphic({ part, live }: GProps) {
  switch (part.type) {
    case "zener": return <Zener part={part} live={live} />;
    case "inductor": return <Inductor part={part} live={live} />;
    default: return null;
  }
}
