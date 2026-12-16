"use client";

import BenchDiagram from "@/components/BenchDiagram";
import { GraphicsDefs } from "@/components/PartGraphics";
import { EXAMPLES } from "@/sim/examples";

/** A still picture of one of the built-in example circuits, drawn with the bench's own parts. */
export default function Hero({ example = "blink" }: { example?: string }) {
  const found = EXAMPLES.find((e) => e.id === example);
  if (!found) return null;
  return (
    <>
      <GraphicsDefs />
      <BenchDiagram doc={found.doc} />
    </>
  );
}
