import type { ActiveModel } from "../solver";

/** The laws of the parts the solver treats as one "X" element. */

/**
 * N-channel MOSFET channel (Shockley's square law, with a soft turn-on). Terminals: drain, gate,
 * source. It works both ways round, as a real channel does.
 */
export function nmosModel(vth: number, k: number): ActiveModel {
  const soft = 0.05;
  return {
    sense: [1],
    memory: 0,
    eval(v, _mem, i, g) {
      const flip = v[0] < v[2];
      const d = flip ? 2 : 0, s = flip ? 0 : 2;
      const vds = v[d] - v[s], x = (v[1] - v[s] - vth) / soft;
      // The voltage above threshold, easing to nothing below it.
      const over = x > 40 ? x * soft : soft * Math.log1p(Math.exp(x));
      const slope = x > 40 ? 1 : 1 / (1 + Math.exp(-x));
      const triode = vds < over;
      const id = triode ? k * (over - vds / 2) * vds : (k / 2) * over * over;
      const gm = (triode ? k * vds : k * over) * slope;
      const gds = (triode ? k * (over - vds) : 0) + 1e-9;
      g.fill(0);
      i[1] = 0;
      i[d] = id;
      i[s] = -id;
      g[d * 3 + d] = gds;
      g[d * 3 + 1] = gm;
      g[d * 3 + s] = -gds - gm;
      for (let u = 0; u < 3; u++) g[s * 3 + u] = -g[d * 3 + u];
    },
  };
}

/**
 * A 7805's regulating part. Terminals: input, output, ground. It passes whichever is least: the
 * current that brings the output to 5 V, what its 1.3 V plus 0.7 Ω of dropout lets through, and its
 * current limit, which tightens when there is a lot of voltage across it. One of these is in charge
 * at a time, and the solver moves between them. Memory: 1 when it has shut itself down; which is in
 * charge; moves made in this step.
 */
export function regulatorModel(volts: number): ActiveModel {
  const REG = 0, DROP = 1, LIMIT = 2, NONE = 3;
  const laws = (v: Float64Array) => {
    const vin = v[0] - v[2], vout = v[1] - v[2];
    return [(volts - vout) / 0.015, (vin - 1.3 - vout) / 0.7, 2.2 - 0.058 * Math.max(0, vin - vout - 10)];
  };
  return {
    sense: [],
    memory: 3,
    begin(mem) {
      mem[2] = 0;
    },
    settle(v, mem) {
      const law = laws(v), was = mem[1];
      const least = law[REG] <= law[DROP] && law[REG] <= law[LIMIT] ? REG : law[DROP] <= law[LIMIT] ? DROP : LIMIT;
      let now = least;
      if (mem[0]) now = NONE;
      else if (law[least] <= 0) now = was === least || was === NONE ? NONE : least;
      if (now === was || mem[2] > 30) return false;
      mem[1] = now;
      mem[2]++;
      return true;
    },
    eval(v, mem, i, g) {
      const vin = v[0] - v[2];
      const out = mem[1] === NONE ? 0 : laws(v)[mem[1]];
      const byIn = mem[1] === DROP ? 1 / 0.7 : 0;
      const byOut = mem[1] === DROP ? -1 / 0.7 : mem[1] === REG ? -1 / 0.015 : 0;
      // What the regulator itself uses: about 5 mA.
      const own = vin > 0 ? (0.005 * vin) / (vin + 0.5) : 0, byOwn = vin > 0 ? 0.0025 / (vin + 0.5) ** 2 : 0;
      i[0] = out + own;
      i[1] = -out;
      i[2] = -own;
      g.set([byIn + byOwn, byOut, -byIn - byOut - byOwn, -byIn, -byOut, byIn + byOut, -byOwn, 0, byOwn]);
    },
  };
}

/** Names for an op-amp model's memory, after its five terminal voltages. */
export const OPAMP = { inside: 0, stage: 1, output: 2, moves: 3, came: 4, gain: 5, on: 6, limit: 7 } as const;

/**
 * One rail-to-rail op-amp of an MCP6002. Terminals: IN+, IN−, output, VDD, VSS.
 *
 * Inside, the difference between the inputs is integrated (1 MHz gain-bandwidth), so within a step
 * the output moves by 2π × 1 MHz × the step × that difference, and settles exactly. It then passes
 * 50 Ω and a current limit. Each stage is a few straight lines, and the solver moves between them:
 * for the voltage, following the inputs or resting at a rail; for the current, free or limited.
 */
export function opampModel(): ActiveModel {
  const M = OPAMP, FOLLOW = 0, TOP = 1, BOTTOM = -1;
  const OHMS = 50;
  const wantOf = (v: Float64Array, mem: Float64Array) => mem[M.inside] + mem[M.gain] * (v[0] - v[1]);
  const targetOf = (v: Float64Array, mem: Float64Array) =>
    v[4] + (mem[M.stage] === TOP ? v[3] - v[4] : mem[M.stage] === BOTTOM ? 0 : wantOf(v, mem));
  return {
    sense: [0, 1],
    memory: 8,
    begin(mem, dt) {
      mem[M.gain] = 2 * Math.PI * 1e6 * dt;
      mem[M.moves] = 0;
      mem[M.came] = 0;
    },
    settle(v, mem) {
      if (!mem[M.on] || mem[M.moves] > 20) return false;
      const was = mem[M.stage], want = wantOf(v, mem);
      let now = want >= v[3] - v[4] ? TOP : want <= 0 ? BOTTOM : FOLLOW;
      if (was === FOLLOW) {
        // Leaving a rail only to be sent straight back means the feedback is positive: the output
        // is on its way to the other rail.
        if (now !== FOLLOW && now === mem[M.came]) now = -now;
      } else {
        // Never straight from rail to rail: with feedback the answer may lie in between.
        if (now !== was) now = FOLLOW;
        mem[M.came] = was;
      }
      mem[M.stage] = now;
      const free = (targetOf(v, mem) - v[2]) / OHMS, held = mem[M.output];
      let side = free > mem[M.limit] ? 1 : free < -mem[M.limit] ? -1 : 0;
      // Likewise the current: a changed voltage, or a limit left behind, is tried unlimited first.
      if (now !== was || side * held < 0) side = 0;
      const moved = now !== was || side !== held;
      mem[M.output] = side;
      if (moved) mem[M.moves]++;
      return moved;
    },
    eval(v, mem, i, g) {
      i.fill(0);
      g.fill(0);
      if (!mem[M.on]) {
        g[2 * 5 + 2] = 1e-9;
        g[2 * 5 + 4] = -1e-9;
        i[2] = 1e-9 * (v[2] - v[4]);
        i[4] = -i[2];
        g[4 * 5 + 2] = -1e-9;
        g[4 * 5 + 4] = 1e-9;
        return;
      }
      const side = mem[M.output], free = side === 0;
      const out = free ? (targetOf(v, mem) - v[2]) / OHMS : side * mem[M.limit];
      // What it gives comes from VDD; what it takes in goes to VSS.
      const rail = out > 0 ? 3 : 4;
      i[2] = -out;
      i[rail] = out;
      if (!free) return;
      const y = 1 / OHMS, k = mem[M.stage] === FOLLOW ? mem[M.gain] * y : 0;
      const slope = [k, -k, -y, mem[M.stage] === TOP ? y : 0, mem[M.stage] === TOP ? 0 : y];
      for (let u = 0; u < 5; u++) {
        g[2 * 5 + u] = -slope[u];
        g[rail * 5 + u] = slope[u];
      }
    },
    end(v, mem) {
      const supply = v[3] - v[4];
      if (mem[M.on]) mem[M.inside] = Math.min(Math.max(mem[M.stage] === FOLLOW ? wantOf(v, mem) : mem[M.stage] === TOP ? supply : 0, 0), Math.max(0, supply));
      else mem[M.inside] = 0;
      if (supply < 1.6) mem[M.stage] = mem[M.output] = 0;
      mem[M.on] = supply >= 1.8 || (mem[M.on] && supply >= 1.6) ? 1 : 0;
      // 6 mA at 1.8 V and 23 mA at 5.5 V, as the datasheet has it.
      mem[M.limit] = 0.006 + 0.0046 * Math.max(0, supply - 1.8);
    },
  };
}

/** Names for a logic gate's memory, after its five terminal voltages. */
export const GATE = { a: 0, b: 1, on: 2, moves: 3, floatA: 4, floatB: 5 } as const;
/** What a floating input is taken for: nothing special, low or high. */
export const FLOATS = { no: 0, low: 1, high: 2 } as const;

/**
 * One two-input CMOS gate. Terminals: A, B, output, VCC, GND. Inputs switch at half the supply and
 * draw nothing; the output is a 45 Ω switch to one rail or the other.
 */
export function gateModel(law: (a: boolean, b: boolean) => boolean): ActiveModel {
  const M = GATE;
  return {
    sense: [0, 1],
    memory: 6,
    begin(mem) {
      mem[M.moves] = 0;
    },
    settle(v, mem) {
      const half = (v[3] - v[4]) / 2;
      const read = (volts: number, was: number, float: number) =>
        float ? (float === FLOATS.high ? 1 : 0) : volts - v[4] > half * (was ? 0.98 : 1.02) ? 1 : 0;
      const a = read(v[0], mem[M.a], mem[M.floatA]), b = read(v[1], mem[M.b], mem[M.floatB]);
      if ((a === mem[M.a] && b === mem[M.b]) || mem[M.moves] >= 6) return false; // a ring of gates never rests
      const was = law(!!mem[M.a], !!mem[M.b]);
      mem[M.a] = a;
      mem[M.b] = b;
      if (law(!!a, !!b) === was) return false;
      mem[M.moves]++;
      return true;
    },
    eval(v, mem, i, g) {
      i.fill(0);
      g.fill(0);
      const rail = law(!!mem[M.a], !!mem[M.b]) ? 3 : 4, y = mem[M.on] ? 1 / 45 : 1e-9;
      i[2] = y * (v[2] - v[rail]);
      i[rail] = -i[2];
      g[2 * 5 + 2] = g[rail * 5 + rail] = y;
      g[2 * 5 + rail] = g[rail * 5 + 2] = -y;
    },
    end(v, mem) {
      const supply = v[3] - v[4];
      mem[M.on] = supply >= 1.9 || (mem[M.on] && supply >= 1.5) ? 1 : 0;
    },
  };
}
