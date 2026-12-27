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
