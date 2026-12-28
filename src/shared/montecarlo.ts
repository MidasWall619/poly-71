// Tolerance runs: each trial gives every part its own random value within its tolerance, from a seeded generator so runs repeat exactly.
import type { SimSetup } from './sim/types';
/** A seeded random number source, so tolerance runs repeat exactly. */
export function emptyRng(seed: number) {
  let s = seed >>> 0 || 1;
  const u = () => {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    return (s + 1) / 4294967297;
  };
  return () => Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u());
}
/** Each part's own tolerance (its data, in ±%) is read as three standard deviations, the way parts are binned; values are kept inside it. A part with no tolerance filled in stays at its value. */
export function varied(setup: SimSetup, g: () => number): SimSetup {
  const pick = (t: number) => {
    const x = Math.max(-3, Math.min(3, g()));
    return Math.max(0.05, 1 + (x * t) / 3);
  };
  return {
    ...setup,
    c: {
      ...setup.c,
      parts: setup.c.parts.map(part => {
        const t = setup.data?.[part.id]?.tol;
        return typeof t === 'number' && t > 0 ? { ...part, vary: pick(t / 100) } : part;
      }),
    },
  };
}
/** Mean, spread and range of a set of numbers, ignoring ones that aren't finite. */
export function stats(xs: number[]) {
  const v = xs.filter(Number.isFinite),
    n = v.length;
  if (!n) return { n: 0, mean: NaN, sd: NaN, min: NaN, max: NaN };
  const mean = v.reduce((a, b) => a + b, 0) / n,
    sd = Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, n - 1));
  return { n, mean, sd, min: Math.min(...v), max: Math.max(...v) };
}
