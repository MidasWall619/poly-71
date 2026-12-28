// T3 checks on a run of the one-tube oscillator deck O1: frequency, levels, distortion, B against A, the STOP fade and
// the gravity trip, in the windows of expected-results.md. Signals: OUT, output A (JA) and output B (JB).
export interface O1Run {
  t: ArrayLike<number>;
  out: ArrayLike<number>;
  a: ArrayLike<number>;
  b: ArrayLike<number>;
}

const slice = (r: O1Run, t0: number, t1: number) => {
  let i0 = 0,
    i1 = r.t.length;
  while (i0 < r.t.length && r.t[i0] < t0) i0++;
  i1 = i0;
  while (i1 < r.t.length && r.t[i1] <= t1) i1++;
  return [i0, i1] as const;
};

/** Frequency from the rising zero crossings of a signal (its mean taken off), interpolated between samples. */
export function frequency(r: O1Run, x: ArrayLike<number>, t0: number, t1: number): number {
  const [i0, i1] = slice(r, t0, t1);
  let m = 0;
  for (let i = i0; i < i1; i++) m += x[i];
  m /= i1 - i0;
  const cross: number[] = [];
  for (let i = i0 + 1; i < i1; i++) {
    const a = x[i - 1] - m,
      b = x[i] - m;
    if (a < 0 && b >= 0) cross.push(r.t[i - 1] + ((r.t[i] - r.t[i - 1]) * -a) / (b - a));
  }
  return cross.length > 1 ? (cross.length - 1) / (cross[cross.length - 1] - cross[0]) : NaN;
}

/** Complex amplitude of x at frequency f over the whole periods in the window (a single-bin DFT, trapezoid rule). */
function bin(r: O1Run, x: ArrayLike<number>, f: number, t0: number, t1: number): [number, number] {
  const periods = Math.floor((t1 - t0) * f),
    [i0, i1] = slice(r, t0, t0 + periods / f);
  let re = 0,
    im = 0;
  for (let i = i0 + 1; i < i1; i++) {
    const h = r.t[i] - r.t[i - 1],
      w = 2 * Math.PI * f;
    const y0 = x[i - 1],
      y1 = x[i];
    re += (h / 2) * (y0 * Math.cos(w * r.t[i - 1]) + y1 * Math.cos(w * r.t[i]));
    im += (h / 2) * (y0 * Math.sin(w * r.t[i - 1]) + y1 * Math.sin(w * r.t[i]));
  }
  const span = r.t[i1 - 1] - r.t[i0];
  return [(2 * re) / span, (2 * im) / span];
}

/** Total harmonic distortion, harmonics 2 to 10, as a fraction of the fundamental. */
export function thd(r: O1Run, x: ArrayLike<number>, f: number, t0: number, t1: number): number {
  const fund = Math.hypot(...bin(r, x, f, t0, t1));
  let s = 0;
  for (let k = 2; k <= 10; k++) s += Math.hypot(...bin(r, x, k * f, t0, t1)) ** 2;
  return Math.sqrt(s) / fund;
}

/** Peak: half the distance between the highest and lowest values in the window. */
export function peak(r: O1Run, x: ArrayLike<number>, t0: number, t1: number): number {
  const [i0, i1] = slice(r, t0, t1);
  let lo = Infinity,
    hi = -Infinity;
  for (let i = i0; i < i1; i++) {
    lo = Math.min(lo, x[i]);
    hi = Math.max(hi, x[i]);
  }
  return (hi - lo) / 2;
}

/** B against A at frequency f: amplitude ratio and phase in degrees (-180 to 180). */
export function bOverA(r: O1Run, f: number, t0: number, t1: number): { ratio: number; deg: number } {
  const [ar, ai] = bin(r, r.a, f, t0, t1),
    [br, bi] = bin(r, r.b, f, t0, t1);
  const ratio = Math.hypot(br, bi) / Math.hypot(ar, ai),
    deg = ((Math.atan2(bi, br) - Math.atan2(ai, ar)) * 180) / Math.PI;
  return { ratio, deg: ((((deg + 180) % 360) + 360) % 360) - 180 };
}

/** The largest step of x between two samples in the window, against what a sine of the same peak and frequency can do. */
export function worstStep(r: O1Run, x: ArrayLike<number>, f: number, t0: number, t1: number): number {
  const [i0, i1] = slice(r, t0, t1);
  let worst = 0;
  for (let i = i0 + 1; i < i1; i++) {
    // a sine of the larger of its size over the last period and 1 mV (below that a step can't be heard over the hiss)
    const allowed = 2 * Math.PI * f * Math.max(peak(r, x, r.t[i] - 1 / f, r.t[i]), 1e-3) * (r.t[i] - r.t[i - 1]);
    worst = Math.max(worst, Math.abs(x[i] - x[i - 1]) / allowed);
  }
  return worst;
}
