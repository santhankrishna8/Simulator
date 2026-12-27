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
