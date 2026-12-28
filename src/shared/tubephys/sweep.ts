// Gain against frequency for one amplifier stage built with the designed tube, including its capacitances, lead
// inductance and an optional tuned load.
import { SS } from './design';

export type Cx = [number, number];
export const cadd = (a: Cx, b: Cx): Cx => [a[0] + b[0], a[1] + b[1]],
  cmul = (a: Cx, b: Cx): Cx => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]],
  cdiv = (a: Cx, b: Cx): Cx => {
    const q = b[0] ** 2 + b[1] ** 2;
    return [(a[0] * b[0] + a[1] * b[1]) / q, (a[1] * b[0] - a[0] * b[1]) / q];
  },
  inv = (a: Cx) => cdiv([1, 0], a);
export function solve(A: Cx[][], b: Cx[]): Cx[] {
  const n = b.length;
  for (let i = 0; i < n; i++) {
    let piv = i;
    for (let r = i + 1; r < n; r++) if (Math.hypot(...A[r][i]) > Math.hypot(...A[piv][i])) piv = r;
    [A[i], A[piv]] = [A[piv], A[i]];
    [b[i], b[piv]] = [b[piv], b[i]];
    for (let r = i + 1; r < n; r++) {
      const k = cdiv(A[r][i], A[i][i]);
      for (let c = i; c < n; c++) A[r][c] = cadd(A[r][c], cmul([-k[0], -k[1]], A[i][c]));
      b[r] = cadd(b[r], cmul([-k[0], -k[1]], b[i]));
    }
  }
  const x: Cx[] = Array(n).fill([0, 0]);
  for (let i = n - 1; i >= 0; i--) {
    let s = b[i];
    for (let c = i + 1; c < n; c++) s = cadd(s, cmul([-A[i][c][0], -A[i][c][1]], x[c]));
    x[i] = cdiv(s, A[i][i]);
  }
  return x;
}
/** A frequency sweep of an amplifier stage: source and load resistance (ohms), load capacitance, lead length and tank tuning. */
export interface SweepOpts {
  rs: number;
  rl: number;
  cl: number /* pF */;
  lead: number /* mm */;
  tank: number /* Hz, 0 = resistive load */;
  q: number;
}
/** Gain against frequency for one stage built with this tube, including its capacitances and lead inductance. */
export function sweep(ss: SS, o: SweepOpts) {
  const Lw = o.lead * 1e-9 /* about 1 nH per mm of lead */,
    fs: number[] = [],
    db: number[] = [],
    ph: number[] = [];
  for (let i = 0; i <= 260; i++) {
    const fr = Math.pow(10, i / 20),
      w = 2 * Math.PI * fr,
      j = (x: number): Cx => [0, x],
      Y = (c: number) => j(w * c);
    // transit time: gm lags and shrinks as the cathode-grid transit becomes a sizeable part of a cycle (Llewellyn, simplified)
    const th = w * ss.tau,
      th2 = w * ss.tau2,
      mag = (1 / Math.sqrt(1 + (th / 2.5) ** 2)) * Math.abs(th2 > 1e-6 ? Math.sin(th2 / 2) / (th2 / 2) : 1),
      gm: Cx = [ss.gm * mag * Math.cos(-th * 0.6 - th2 / 2), ss.gm * mag * Math.sin(-th * 0.6 - th2 / 2)],
      gin = (ss.gm * th * th) / 20;
    let YL: Cx = cadd([1 / o.rl, 0], Y(o.cl * 1e-12));
    if (o.tank > 0) {
      const w0 = 2 * Math.PI * o.tank,
        Lt = o.rl / (o.q * w0),
        Ct = 1 / (w0 * w0 * Lt);
      YL = cadd(cadd([1 / o.rl, 0], Y(Ct + o.cl * 1e-12)), inv(j(w * Lt)));
    }
    const Zs: Cx = cadd([o.rs + 1e-3, 0], j(w * Lw)),
      Yk: Cx = inv(cadd([1e-3, 0], j(w * Lw))); // grid and cathode leads

    // nodes: grid (g), plate (p), cathode (k); unknowns Vg, Vp, Vk; source 1 V through Zs into g
    const ys = inv(Zs),
      A: Cx[][] = [
        [cadd(cadd(ys, Y(ss.cgk + ss.cga)), [gin, 0]), [-0, -w * ss.cga], cadd([-gin, 0], Y(-ss.cgk))],
        [
          cadd(gm, Y(-ss.cga)),
          cadd(cadd(cadd([1 / ss.rp, 0], Y(ss.cga + ss.cak)), YL), [0, 0]),
          cadd(cadd([-gm[0] - 1 / ss.rp, -gm[1]], Y(-ss.cak)), [0, 0]),
        ],
        [
          cadd(cadd([-gm[0] - gin, -gm[1]], Y(-ss.cgk)), [0, 0]),
          cadd([-1 / ss.rp, 0], Y(-ss.cak)),
          cadd(cadd(cadd(cadd(Yk, [gm[0] + 1 / ss.rp + gin, gm[1]]), Y(ss.cgk + ss.cak)), [0, 0]), [0, 0]),
        ],
      ];
    const x = solve(A, [ys, [0, 0], [0, 0]]),
      g = Math.hypot(...x[1]);
    fs.push(fr);
    db.push(20 * Math.log10(Math.max(g, 1e-12)));
    ph.push((Math.atan2(x[1][1], x[1][0]) * 180) / Math.PI);
  }
  const marks: [string, number][] = [],
    av = ss.gm * (1 / (1 / ss.rp + 1 / o.rl)),
    cin = ss.cgk + ss.cga * (1 + av);
  marks.push(
    ['Miller input pole', 1 / (2 * Math.PI * o.rs * cin)],
    ['Output pole', 1 / (((2 * Math.PI) / (1 / ss.rp + 1 / o.rl)) * (ss.cak + o.cl * 1e-12 + ss.cga))],
    ['Lead resonance', 1 / (2 * Math.PI * Math.sqrt(Lw * ss.cgk))],
    ['Transit-time limit', 1 / (2 * Math.PI * ss.tau)],
  );
  const top = Math.max(...db),
    unity = fs.find((_, i) => i > 0 && db[i] < 0 && db[i - 1] >= 0 && fs[i] > 10);
  return { fs, db, ph, marks: marks.filter(m => isFinite(m[1]) && m[1] > 1 && m[1] < 1e13), mid: top, unity, cin };
}
