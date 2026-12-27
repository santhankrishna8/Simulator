import type { PartType } from "../catalog";
import type { Part } from "../model";
import { zenerSpec } from "./zener";

/** What to buy for the parts in this folder. */
export const ANALOG_REAL: Partial<Record<PartType, (p: Part) => { name: string; note?: string }>> = {
  zener: (p) => ({ name: `${zenerSpec(p.props.volts).name} zener diode, ${zenerSpec(p.props.volts).v} V, 1 W`, note: "the stripe marks the cathode, which faces the positive side" }),
};

/** Sense checks for whatever of them is on the bench. */
export function analogChecks(has: (t: PartType) => boolean): string[] {
  const out: string[] = [];
  if (has("zener")) out.push("A zener diode goes in backwards, stripe toward the positive side, and needs a resistor between it and the supply.");
  return out;
}
