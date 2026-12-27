import { zenerSpec } from "@/sim/analog/zener";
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

export function AnalogGraphic({ part, live }: GProps) {
  switch (part.type) {
    case "zener": return <Zener part={part} live={live} />;
    default: return null;
  }
}
