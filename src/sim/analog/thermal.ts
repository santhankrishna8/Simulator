const AIR = 25;

/** Warming of a TO-220 part's chip: it settles `perWatt` degrees above the room for each watt, over about a minute. */
export class Thermal {
  celsius = AIR;

  step(watts: number, perWatt: number, dt: number) {
    const capacity = 0.8; // joules per degree: a small copper tab and its plastic
    this.celsius += ((Math.max(0, watts) - (this.celsius - AIR) / perWatt) / capacity) * dt;
  }
  /** Where it would end up if this went on. */
  static settles = (watts: number, perWatt: number) => AIR + Math.max(0, watts) * perWatt;
}

/** TO-220 without and with a small clip-on heatsink, in °C per watt. */
export const TO220_BARE = 62;
export const TO220_SINK = 25;
