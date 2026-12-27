import { Fragment, useMemo } from "react";
import { buildDiagram, type Diagram } from "@/schematic/diagram";
import { FONT, INK, drawDiagram, viewOf, type Prim } from "@/schematic/draw";
import type { Doc } from "@/sim/model";

export function Prims({ prims, ink = INK, bolder = 0 }: { prims: Prim[]; ink?: string; bolder?: number }) {
  return prims.map((p, i) => {
    if (p.t === "text") {
      return <text key={i} x={p.x} y={p.y} fontSize={p.size} textAnchor={p.anchor} fontWeight={p.bold ? 600 : undefined} fill={ink === INK ? (p.color ?? INK) : ink}>{p.text}</text>;
    }
    const fill = p.fill === INK ? ink : (p.fill ?? "none");
    const stroke = p.width === 0 ? undefined : ink;
    const width = p.width === 0 ? undefined : (p.width ?? 1.7) + bolder;
    if (p.t === "circle") return <circle key={i} cx={p.x} cy={p.y} r={p.r + bolder * 0.5} fill={fill} stroke={stroke} strokeWidth={width} />;
    return <path key={i} d={p.d} fill={fill} stroke={stroke} strokeWidth={width} strokeDasharray={p.dash} transform={p.transform} />;
  });
}

/** Wide, unseen copies of the lines, so that a thin wire is easy to point at. */
export function HitArea({ prims }: { prims: Prim[] }) {
  return prims.map((p, i) => (
    <Fragment key={i}>
      {p.t === "path" && <path d={p.d} transform={p.transform} fill={p.fill ? "transparent" : "none"} stroke="transparent" strokeWidth={13} />}
      {p.t === "circle" && <circle cx={p.x} cy={p.y} r={p.r + 5} fill="transparent" />}
    </Fragment>
  ));
}

export const SVG_STYLE = { fontFamily: FONT, strokeLinecap: "round", strokeLinejoin: "round" } as const;

/** A still schematic, for the printed guide. */
export default function SchematicDrawing({ doc }: { doc: Doc }) {
  const dia: Diagram = useMemo(() => buildDiagram(doc), [doc]);
  const v = viewOf(dia);
  return (
    <svg className="schematic-still" viewBox={`${v.x} ${v.y} ${v.w} ${v.h}`} style={{ ...SVG_STYLE, maxWidth: v.w * 1.3 }} role="img" aria-label="Schematic of the circuit">
      {drawDiagram(dia).map((g) => <g key={g.key}><Prims prims={g.prims} /></g>)}
    </svg>
  );
}
