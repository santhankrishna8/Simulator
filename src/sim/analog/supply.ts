/** Watches a chip's supply for the two mistakes that kill it: too much voltage, and the wrong way round. */
export class SupplyGuard {
  private over = 0;
  private back = 0;

  step(volts: number, max: number, dt: number): "over" | "reversed" | undefined {
    this.over = volts > max ? this.over + dt : 0;
    this.back = volts < -0.6 ? this.back + dt : 0;
    if (this.over > 0.005) return "over";
    if (this.back > 0.005) return "reversed";
  }
}
