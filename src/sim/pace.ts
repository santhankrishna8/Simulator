/** Speeds the simulation can run at, as simulated seconds per real second. */
export const PACES = [1, 1 / 2, 1 / 10, 1 / 100] as const;
export type Pace = (typeof PACES)[number];
export const paceName = (pace: number) => (pace === 1 ? "Full speed" : `1/${Math.round(1 / pace)} speed`);

/** The solver's own step. Slow motion moves in whole steps, so it works out the same physics as full speed. */
const STEP = 0.0002;
/** The longest a frame may cover, so a page that was asleep does not try to catch up. */
const MAX_WALL = 0.05;

/** Turns real time into simulated time. */
export class Pacer {
  pace: number = 1;
  /** How well the machine keeps up with the chosen speed: 1 is fully. */
  speed = 1;
  /** Simulated time that is due but shorter than a step. */
  private owed = 0;

  restart(pace = this.pace) {
    this.pace = pace;
    this.speed = 1;
    this.owed = 0;
  }

  /** How far to move the simulation after this many real seconds; 0 if it is not time for a step yet. */
  take(wall: number): number {
    const real = Math.min(MAX_WALL, wall);
    this.speed = this.speed * 0.9 + Math.min(1, real / wall) * 0.1;
    if (this.pace === 1) return real;
    this.owed += real * this.pace;
    const steps = Math.floor(this.owed / STEP + 1e-6);
    this.owed = Math.max(0, this.owed - steps * STEP);
    return steps * STEP;
  }
}
