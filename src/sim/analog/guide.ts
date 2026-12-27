import { formatSI, type PartType } from "../catalog";
import type { Part } from "../model";
import { inductorSpec } from "./inductor";
import { logicSpec } from "./logic";
import { zenerSpec } from "./zener";

/** What to buy for the parts in this folder. */
export const ANALOG_REAL: Partial<Record<PartType, (p: Part) => { name: string; note?: string }>> = {
  zener: (p) => ({ name: `${zenerSpec(p.props.volts).name} zener diode, ${zenerSpec(p.props.volts).v} V, 1 W`, note: "the stripe marks the cathode, which faces the positive side" }),
  inductor: (p) => ({ name: `${formatSI(Number(p.props.henries), "H")} radial inductor (choke)`, note: `rated for ${formatSI(inductorSpec(p.props.henries).amps, "A")} or more; about ${formatSI(inductorSpec(p.props.henries).ohms, "Ω")} of wire` }),
  nmos: () => ({ name: "IRLZ44N logic-level N-channel MOSFET", note: "TO-220 package; with the writing toward you the legs are gate, drain, source. The metal tab is joined to the drain" }),
  regulator: (p) => ({ name: `7805 voltage regulator (L7805CV)${p.props.sink === "yes" ? " with a clip-on TO-220 heatsink" : ""}`, note: "TO-220 package; with the writing toward you the legs are input, ground, output" }),
  opamp: () => ({ name: "MCP6002 dual op-amp", note: "8-pin DIP (MCP6002-I/P); the notch marks the end with pins 1 and 8. An LM358 has the same pins, but its output stops about 1.5 V below the supply" }),
  ne555: () => ({ name: "NE555 timer", note: "8-pin DIP; the notch marks the end with pins 1 and 8" }),
  logic: (p) => ({ name: `${logicSpec(p.props.fn).chip} (four ${logicSpec(p.props.fn).name} gates)`, note: "14-pin DIP; the notch marks the end with pins 1 and 14" }),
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
  if (has("regulator")) out.push("Check the regulator's legs twice: input, ground, output. Backwards, it is destroyed at once. It gets hot in use, so do not touch its metal tab.");
  if (has("regulator") && !has("capacitor")) out.push("Give the regulator a capacitor of 330 nF or more from input to ground, and 100 nF or more from output to ground.");
  if (has("opamp")) out.push("Never give the op-amp more than 6 V. Place a 100 nF capacitor between its VDD and VSS pins, close to the chip.");
  if (has("ne555")) out.push("Place a 100 nF capacitor between the 555's VCC and GND, and 10 nF from CTRL to ground, to keep its timing steady.");
  if (has("logic")) out.push("Never give the logic chip more than 6 V. Tie the inputs of its spare gates to ground, and place a 100 nF capacitor between its VCC and GND.");
  return out;
}
