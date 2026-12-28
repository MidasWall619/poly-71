// Working out each photo's camera from the mat's markers.
// 1. For each photo, the homography taking the flat mat to the photo (from every marker corner found).
// 2. The focal length that best fits all those homographies at once (Zhang's method, with square pixels and the
//    image centre as a first guess), and each photo's place from its homography.
// 3. Everything refined together (bundle adjustment, Levenberg–Marquardt): one lens for all photos (focal length,
//    centre, two lens-bend terms) and a place for each, so that every marker corner lands where it was seen.
//    Corners that still miss by much more than the rest are dropped as misreads and the fit is done again.
import {
  cholSolve,
  cross,
  mv3,
  nearestRotation,
  nullVector,
  rodrigues,
  unrodrigues,
  inv3,
  type M3,
  type V3,
} from './linalg';
import { project, type Camera, type Lens } from './camera';

/** A known point on the mat (mm, z = 0) and where it was seen in one photo (pixels). */
export interface Seen {
  X: [number, number];
  x: [number, number];
}

/** The homography taking mat points to photo points (3 × 3, row-major), by the normalised direct linear method. */
export function homography(pts: Seen[]): M3 | null {
  if (pts.length < 4) return null;
  const norm = (P: [number, number][]) => {
    const mx = P.reduce((a, p) => a + p[0], 0) / P.length,
      my = P.reduce((a, p) => a + p[1], 0) / P.length,
      d = P.reduce((a, p) => a + Math.hypot(p[0] - mx, p[1] - my), 0) / P.length || 1,
      s = Math.SQRT2 / d;
    return {
      T: [s, 0, -s * mx, 0, s, -s * my, 0, 0, 1],
      f: (p: [number, number]) => [s * (p[0] - mx), s * (p[1] - my)],
    };
  };
  const a = norm(pts.map(p => p.X)),
    b = norm(pts.map(p => p.x)),
    A: number[] = [];
  for (const p of pts) {
    const [X, Y] = a.f(p.X),
      [u, v] = b.f(p.x);
    A.push(-X, -Y, -1, 0, 0, 0, u * X, u * Y, u);
    A.push(0, 0, 0, -X, -Y, -1, v * X, v * Y, v);
  }
  const h = nullVector(A, A.length / 9, 9);
  // H = Tb⁻¹ · Hn · Ta
  const Hn = h as M3,
    Tb = inv3(b.T),
    H = mul(mul(Tb, Hn), a.T);
  return H.map(x => x / H[8]);
}
const mul = (A: M3, B: M3): M3 => {
  const o = new Array(9).fill(0);
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) o[i * 3 + j] += A[i * 3 + k] * B[k * 3 + j];
  return o;
};

/** The focal length (pixels) that best fits these homographies, for square pixels centred at (cx, cy). NaN if they can't say. */
export function focalFrom(Hs: M3[], cx: number, cy: number): number {
  let num = 0,
    den = 0;
  for (const H0 of Hs) {
    // move the centre to the origin
    const H = [
      H0[0] - cx * H0[6],
      H0[1] - cx * H0[7],
      H0[2] - cx * H0[8],
      H0[3] - cy * H0[6],
      H0[4] - cy * H0[7],
      H0[5] - cy * H0[8],
      H0[6],
      H0[7],
      H0[8],
    ];
    const [h11, h12, , h21, h22, , h31, h32] = H;
    // h1ᵀ ω h2 = 0 and h1ᵀ ω h1 = h2ᵀ ω h2, with ω = diag(1/f², 1/f², 1): linear in x = 1/f²
    const rows: [number, number][] = [
      [h11 * h12 + h21 * h22, h31 * h32],
      [h11 * h11 + h21 * h21 - h12 * h12 - h22 * h22, h31 * h31 - h32 * h32],
    ];
    for (const [a, b] of rows) {
      // scale each row so every photo counts alike
      const s = 1 / (Math.abs(a) + 1e-30);
      num += -a * b * s * s;
      den += a * a * s * s;
    }
  }
  const x = num / den;
  return x > 0 ? 1 / Math.sqrt(x) : NaN;
}

/** A photo's place from its homography and the lens (no lens bend yet). */
export function poseFrom(H: M3, l: Lens): { r: V3; t: V3 } {
  const Ki = [1 / l.f, 0, -l.cx / l.f, 0, 1 / l.f, -l.cy / l.f, 0, 0, 1],
    h1 = mv3(Ki, [H[0], H[3], H[6]]),
    h2 = mv3(Ki, [H[1], H[4], H[7]]),
    h3 = mv3(Ki, [H[2], H[5], H[8]]);
  let lam = 2 / (Math.hypot(...h1) + Math.hypot(...h2));
  if (h3[2] * lam < 0) lam = -lam; // the mat is in front of the camera
  const r1 = h1.map(x => x * lam) as V3,
    r2 = h2.map(x => x * lam) as V3,
    r3 = cross(r1, r2),
    R = nearestRotation([r1[0], r2[0], r3[0], r1[1], r2[1], r3[1], r1[2], r2[2], r3[2]]);
  return { r: unrodrigues(R), t: h3.map(x => x * lam) as V3 };
}

/** Pixels off: how far each seen point is from where the camera puts it. */
function residuals(lens: Lens, pose: { r: V3; t: V3 }, pts: Seen[], out: Float64Array, o = 0) {
  const c = { ...lens, R: rodrigues(pose.r), t: pose.t };
  for (let i = 0; i < pts.length; i++) {
    const p = project(c, [pts[i].X[0], pts[i].X[1], 0]);
    out[o + 2 * i] = (Number.isFinite(p[0]) ? p[0] : 1e6) - pts[i].x[0];
    out[o + 2 * i + 1] = (Number.isFinite(p[1]) ? p[1] : 1e6) - pts[i].x[1];
  }
}

export interface Calibration {
  lens: Lens;
  /** One per photo, in order; null for a photo where too few markers were seen. */
  poses: ({ r: V3; t: V3 } | null)[];
  /** Root-mean-square miss of all marker corners, pixels. */
  rms: number;
  /** How many corners were used, and how many were dropped as misreads. */
  used: number;
  dropped: number;
}

/**
 * Finds the lens and every photo's place from the marker corners seen in each (photo size w × h). Photos with fewer
 * than `least` corners (four markers) are left out.
 */
export function calibrate(seen: Seen[][], w: number, h: number, least = 16): Calibration {
  const ok = seen.map(s => s.length >= least);
  const Hs = seen.map((s, i) => (ok[i] ? homography(s) : null));
  const good = Hs.filter(Boolean) as M3[];
  if (good.length < 3)
    throw new Error(
      'The mat has to be seen clearly in at least three photos. Make sure most of its ring is in each one.',
    );
  let f = focalFrom(good, w / 2, h / 2);
  if (!Number.isFinite(f) || f < 0.2 * Math.max(w, h) || f > 8 * Math.max(w, h)) f = 0.9 * Math.max(w, h);
  let lens: Lens = { f, cx: w / 2, cy: h / 2, k1: 0, k2: 0 };
  let poses = Hs.map(H => (H ? poseFrom(H, lens) : null));
  let pts = seen.map((s, i) => (ok[i] ? s : []));
  let dropped = 0;
  for (let round = 0; round < 3; round++) {
    ({ lens, poses } = adjust(lens, poses, pts, round === 0 ? 60 : 40));
    // drop corners that miss by far more than the rest (a misread marker), then fit again
    const errs: number[] = [];
    pts.forEach((s, i) => {
      if (!poses[i] || !s.length) return;
      const r = new Float64Array(s.length * 2);
      residuals(lens, poses[i]!, s, r);
      for (let k = 0; k < s.length; k++) errs.push(Math.hypot(r[2 * k], r[2 * k + 1]));
    });
    const sorted = [...errs].sort((a, b) => a - b),
      med = sorted[Math.floor(sorted.length / 2)] || 0,
      cut = Math.max(1, 5 * med);
    let k = 0,
      gone = 0;
    pts = pts.map((s, i) => {
      if (!poses[i] || !s.length) return s;
      const keep = s.filter(() => errs[k++] <= cut);
      gone += s.length - keep.length;
      return keep;
    });
    dropped += gone;
    if (!gone) break;
  }
  let sq = 0,
    n = 0;
  pts.forEach((s, i) => {
    if (!poses[i] || !s.length) return;
    const r = new Float64Array(s.length * 2);
    residuals(lens, poses[i]!, s, r);
    for (const x of r) sq += x * x;
    n += s.length;
  });
  return { lens, poses, rms: Math.sqrt(sq / Math.max(1, n)), used: n, dropped };
}

/** Levenberg–Marquardt over the shared lens and every photo's place. */
function adjust(lens0: Lens, poses0: ({ r: V3; t: V3 } | null)[], pts: Seen[][], iters: number) {
  const P = poses0.map((p, i) => (p && pts[i].length ? i : -1)).filter(i => i >= 0),
    NL = 5,
    N = NL + 6 * P.length;
  const pack = (l: Lens, ps: ({ r: V3; t: V3 } | null)[]) => {
    const x = new Float64Array(N);
    x.set([l.f, l.cx, l.cy, l.k1, l.k2]);
    P.forEach((i, k) => x.set([...ps[i]!.r, ...ps[i]!.t], NL + 6 * k));
    return x;
  };
  const lensOf = (x: Float64Array): Lens => ({ f: x[0], cx: x[1], cy: x[2], k1: x[3], k2: x[4] });
  const poseOf = (x: Float64Array, k: number) => ({
    r: [x[NL + 6 * k], x[NL + 6 * k + 1], x[NL + 6 * k + 2]] as V3,
    t: [x[NL + 6 * k + 3], x[NL + 6 * k + 4], x[NL + 6 * k + 5]] as V3,
  });
  const cost = (x: Float64Array) => {
    let s = 0;
    P.forEach((i, k) => {
      const r = new Float64Array(pts[i].length * 2);
      residuals(lensOf(x), poseOf(x, k), pts[i], r);
      for (const v of r) s += v * v;
    });
    return s;
  };
  let x: Float64Array = pack(lens0, poses0),
    c = cost(x),
    mu = 1e-3;
  // step sizes for numerical derivatives
  const step = (j: number) => (j === 0 ? 1e-3 * x[0] : j < 3 ? 1e-3 : j < 5 ? 1e-6 : (j - NL) % 6 < 3 ? 1e-6 : 1e-4);
  for (let it = 0; it < iters; it++) {
    const A = new Float64Array(N * N),
      g = new Float64Array(N);
    P.forEach((i, k) => {
      const m = pts[i].length * 2,
        r0 = new Float64Array(m);
      residuals(lensOf(x), poseOf(x, k), pts[i], r0);
      // columns of the Jacobian that touch this photo: the lens (5) and its own place (6)
      const cols = [0, 1, 2, 3, 4, ...[0, 1, 2, 3, 4, 5].map(q => NL + 6 * k + q)],
        J = cols.map(j => {
          const hstep = step(j),
            xp = x.slice(),
            xm = x.slice();
          xp[j] += hstep;
          xm[j] -= hstep;
          const rp = new Float64Array(m),
            rm = new Float64Array(m);
          residuals(lensOf(xp), poseOf(xp, k), pts[i], rp);
          residuals(lensOf(xm), poseOf(xm, k), pts[i], rm);
          return rp.map((v, q) => (v - rm[q]) / (2 * hstep));
        });
      for (let a = 0; a < cols.length; a++) {
        let s = 0;
        for (let q = 0; q < m; q++) s += J[a][q] * r0[q];
        g[cols[a]] += s;
        for (let b = 0; b <= a; b++) {
          let t = 0;
          for (let q = 0; q < m; q++) t += J[a][q] * J[b][q];
          A[cols[a] * N + cols[b]] += t;
          if (a !== b) A[cols[b] * N + cols[a]] += t;
        }
      }
    });
    let improved = false;
    for (let tries = 0; tries < 10; tries++) {
      const M = A.slice();
      for (let j = 0; j < N; j++) M[j * N + j] += mu * (A[j * N + j] + 1e-9);
      const d = cholSolve(
        M,
        g.map(v => -v),
        N,
      );
      if (!d) {
        mu *= 10;
        continue;
      }
      const xn: Float64Array = Float64Array.from(x, (v, j) => v + d[j]),
        cn = cost(xn);
      if (cn < c) {
        const gain = (c - cn) / c;
        x = xn;
        c = cn;
        mu = Math.max(1e-9, mu / 3);
        improved = true;
        if (gain < 1e-10) it = iters;
        break;
      }
      mu *= 10;
    }
    if (!improved) break;
  }
  const poses = poses0.map(() => null as { r: V3; t: V3 } | null);
  P.forEach((i, k) => (poses[i] = poseOf(x, k)));
  return { lens: lensOf(x), poses };
}
/** A full camera for photo i of a calibration. */
export const cameraOf = (c: Calibration, i: number, w: number, h: number): Camera | null =>
  c.poses[i] ? { ...c.lens, ...c.poses[i]!, w, h } : null;
