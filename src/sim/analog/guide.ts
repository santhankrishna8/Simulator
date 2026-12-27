import { formatSI, type PartType } from "../catalog";
import type { Part } from "../model";
import { inductorSpec } from "./inductor";
import { zenerSpec } from "./zener";

/** What to buy for the parts in this folder. */
export const ANALOG_REAL: Partial<Record<PartType, (p: Part) => { name: string; note?: string }>> = {
  zener: (p) => ({ name: `${zenerSpec(p.props.volts).name} zener diode, ${zenerSpec(p.props.volts).v} V, 1 W`, note: "the stripe marks the cathode, which faces the positive side" }),
  inductor: (p) => ({ name: `${formatSI(Number(p.props.henries), "H")} radial inductor (choke)`, note: `rated for ${formatSI(inductorSpec(p.props.henries).amps, "A")} or more; about ${formatSI(inductorSpec(p.props.henries).ohms, "Ω")} of wire` }),
  nmos: () => ({ name: "IRLZ44N logic-level N-channel MOSFET", note: "TO-220 package; with the writing toward you the legs are gate, drain, source. The metal tab is joined to the drain" }),
};

/** Sense checks for whatever of them is on the bench. */
export function analogChecks(has: (t: PartType) => boolean): string[] {
  const out: string[] = [];
  if (has("zener")) out.push("A zener diode goes in backwards, stripe toward the positive side, and needs a resistor between it and the supply.");
  if (has("inductor")) out.push("An inductor gives a sharp voltage kick when its current is cut off. Give that current another path, such as a diode, and do not touch the bare leads while you switch it.");
  if (has("nmos")) {
    out.push("Join the ground of the MOSFET's supply to the Arduino's ground, or the gate voltage means nothing. Check it is a logic-level type: IRLZ44N, not IRFZ44N.");
    if ((has("motor") || has("relay") || has("inductor")) && !has("diode")) out.push("Add a diode across the motor or coil that the MOSFET switches, stripe toward the positive side.");
  }
  return out;
}
