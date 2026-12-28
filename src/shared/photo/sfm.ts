// Working out the cameras from the photos alone (no mat), as photogrammetry programs do (structure from motion).
// 1. Points matched between every pair of photos, kept only where they agree with one camera motion (the
//    essential matrix, by eight-point RANSAC).
// 2. Matches chained into tracks: one spot on the object seen in several photos.
// 3. Start from the pair that sees the most with the widest angle between them; place both cameras; put each
//    shared spot in 3D where the two lines of sight cross.
// 4. Add the other photos one by one: each placed from spots already in 3D (DLT, RANSAC, then refined); more spots
//    put in 3D as they become seen twice.
// 5. Everything refined together, the shared lens too (bundle adjustment with the Schur complement, so thousands
//    of spots stay quick). Spots that still miss are dropped.
// The size of the result is unknown (photos alone can't tell 1 mm from 1 m): the person gives one real size.
import { cholSolve, cross, nearestRotation, nullVector, rodrigues, svd, unrodrigues, type M3, type V3 } from './linalg';
import { match, type Features } from './features';
import type { Lens } from './camera';

export interface Placed {
  r: V3;
  t: V3;
}
export interface SfM {
  lens: Lens;
  /** One per photo; null for a photo that couldn't be placed. */
  poses: (Placed | null)[];
  /** The spots in 3D, and which photos see each. */
  points: { X: V3; seen: number }[];
  rms: number;
}

// RANSAC's random picks: started afresh for every reconstruction, so the same photos always give the same answer
let seed = 12345;
const rnd = () => {
  seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
  return seed / 4294967296;
};

/** A pixel as a direction from the camera (x/z, y/z), with the lens bend taken out. */
function norm(l: Lens, x: number, y: number): [number, number] {
  const a0 = (x - l.cx) / l.f,
    b0 = (y - l.cy) / l.f;
  let a = a0,
    b = b0;
  for (let i = 0; i < 8; i++) {
    const r2 = a * a + b * b,
      d = 1 + l.k1 * r2 + l.k2 * r2 * r2;
    a = a0 / d;
    b = b0 / d;
  }
  return [a, b];
}

/** The essential matrix from 8 or more direction pairs (normalised eight-point, made truly essential). */
function eight(p: [number, number][], q: [number, number][]): M3 | null {
  // centre and scale each side's points first (Hartley): an object that fills only part of the view otherwise
  // makes the equations badly balanced
  const unit = (P: [number, number][]) => {
    const mx = P.reduce((a, v) => a + v[0], 0) / P.length,
      my = P.reduce((a, v) => a + v[1], 0) / P.length,
      d = P.reduce((a, v) => a + Math.hypot(v[0] - mx, v[1] - my), 0) / P.length || 1,
      k = Math.SQRT2 / d;
    return { T: [k, 0, -k * mx, 0, k, -k * my, 0, 0, 1] as M3, P: P.map(v => [k * (v[0] - mx), k * (v[1] - my)]) };
  };
  const a = unit(p),
    b = unit(q),
    A: number[] = [];
  for (let i = 0; i < p.length; i++) {
    const [x1, y1] = a.P[i],
      [x2, y2] = b.P[i];
    A.push(x2 * x1, x2 * y1, x2, y2 * x1, y2 * y1, y2, x1, y1, 1);
  }
  const en = nullVector(A, p.length, 9),
    e = mul(mul(tr(b.T), en as M3), a.T);
  // two equal singular values and a zero one
  const { U, s, V } = svd3(e as M3);
  if (!U) return null;
  const m = (s[0] + s[1]) / 2,
    D = [m, 0, 0, 0, m, 0, 0, 0, 0];
  return mul(mul(U, D), tr(V));
}
/** Full SVD of a 3 × 3 (U from A·V/s; the third column completed to a right-handed basis). */
function svd3(A: M3): { U: M3 | null; s: number[]; V: M3 } {
  const { s, V } = svd(A, 3, 3),
    U = new Array(9).fill(0);
  for (let j = 0; j < 2; j++) {
    if (s[j] < 1e-15) return { U: null, s, V };
    for (let i = 0; i < 3; i++)
      U[i * 3 + j] = (A[i * 3] * V[j] + A[i * 3 + 1] * V[3 + j] + A[i * 3 + 2] * V[6 + j]) / s[j];
  }
  const c = cross([U[0], U[3], U[6]], [U[1], U[4], U[7]]);
  U[2] = c[0];
  U[5] = c[1];
  U[8] = c[2];
  return { U, s, V };
}
const mul = (A: M3, B: M3): M3 => {
  const o = new Array(9).fill(0);
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) o[i * 3 + j] += A[i * 3 + k] * B[k * 3 + j];
  return o;
};
const tr = (A: M3): M3 => [A[0], A[3], A[6], A[1], A[4], A[7], A[2], A[5], A[8]];
/** How far a pair is from fitting E (Sampson distance, in direction units). */
function sampson(E: M3, p: [number, number], q: [number, number]) {
  const Ex = [E[0] * p[0] + E[1] * p[1] + E[2], E[3] * p[0] + E[4] * p[1] + E[5], E[6] * p[0] + E[7] * p[1] + E[8]],
    Etq = [E[0] * q[0] + E[3] * q[1] + E[6], E[1] * q[0] + E[4] * q[1] + E[7], E[2] * q[0] + E[5] * q[1] + E[8]],
    e = q[0] * Ex[0] + q[1] * Ex[1] + Ex[2];
  return (e * e) / (Ex[0] ** 2 + Ex[1] ** 2 + Etq[0] ** 2 + Etq[1] ** 2);
}
/** The essential matrix that the most pairs agree with (RANSAC), and which pairs those are. */
export function essential(p: [number, number][], q: [number, number][], tol: number): { E: M3; in: boolean[] } | null {
  if (p.length < 12) return null;
  let best: { E: M3; in: boolean[]; n: number } | null = null;
  const t2 = tol * tol;
  for (let it = 0; it < 600; it++) {
    const pick = new Set<number>();
    while (pick.size < 8) pick.add(Math.floor(rnd() * p.length));
    const idx = [...pick],
      E = eight(
        idx.map(i => p[i]),
        idx.map(i => q[i]),
      );
    if (!E) continue;
    const inl = p.map((_, i) => sampson(E, p[i], q[i]) < t2),
      n = inl.filter(Boolean).length;
    if (!best || n > best.n) best = { E, in: inl, n };
    if (n > 0.85 * p.length) break;
  }
  if (!best || best.n < 12) return null;
  // refine the camera motion itself (rotation and direction of travel) to fit every agreeing pair best, with misfits
  // counting less the worse they are, then take the pairs that agree with that
  const E = polish(best.E, p, q, tol);
  const inl = p.map((_, i) => sampson(E, p[i], q[i]) < t2);
  return inl.filter(Boolean).length >= best.n * 0.9 ? { E, in: inl } : best;
}
/** E = [t]× R from a rotation vector and a direction (two angles). */
const fromMotion = (r: V3, th: number, ph: number): M3 => {
  const t = [Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph), Math.cos(th)],
    T: M3 = [0, -t[2], t[1], t[2], 0, -t[0], -t[1], t[0], 0];
  return mul(T, rodrigues(r));
};
/** Levenberg–Marquardt on the five numbers of a camera motion, robust (Cauchy) to the odd wrong match. */
function polish(E0: M3, p: [number, number][], q: [number, number][], tol: number): M3 {
  const mo = motion(E0, p, q);
  if (!mo) return E0;
  const tn = Math.hypot(...mo.t);
  let x = [...unrodrigues(mo.R), Math.acos(Math.max(-1, Math.min(1, mo.t[2] / tn))), Math.atan2(mo.t[1], mo.t[0])];
  const c2 = tol * tol,
    cost = (v: number[]) => {
      const E = fromMotion([v[0], v[1], v[2]], v[3], v[4]);
      let s = 0;
      for (let i = 0; i < p.length; i++) s += Math.log(1 + sampson(E, p[i], q[i]) / c2);
      return s;
    };
  let c = cost(x),
    mu = 1e-2;
  for (let it = 0; it < 60; it++) {
    // gradient and an approximate Hessian (Gauss–Newton from the residual square roots)
    const res = (v: number[]) => {
      const E = fromMotion([v[0], v[1], v[2]], v[3], v[4]);
      return p.map((_, i) => Math.sqrt(Math.log(1 + sampson(E, p[i], q[i]) / c2)));
    };
    const r0 = res(x),
      J = x.map((_, j) => {
        const a = x.slice(),
          b = x.slice();
        a[j] += 1e-6;
        b[j] -= 1e-6;
        const ra = res(a),
          rb = res(b);
        return ra.map((v, i) => (v - rb[i]) / 2e-6);
      });
    const A = new Float64Array(25),
      g = new Float64Array(5);
    for (let a = 0; a < 5; a++) {
      for (let i = 0; i < p.length; i++) g[a] += J[a][i] * r0[i];
      for (let b = 0; b < 5; b++) for (let i = 0; i < p.length; i++) A[a * 5 + b] += J[a][i] * J[b][i];
    }
    let ok = false;
    for (let tries = 0; tries < 8; tries++) {
      const M = A.slice();
      for (let j = 0; j < 5; j++) M[j * 6] += mu * (A[j * 6] + 1e-12);
      const d = cholSolve(
        M,
        g.map(v => -v),
        5,
      );
      if (!d) {
        mu *= 10;
        continue;
      }
      const xn = x.map((v, j) => v + d[j]),
        cn = cost(xn);
      if (cn < c) {
        const gain = (c - cn) / c;
        [x, c] = [xn, cn];
        mu = Math.max(1e-9, mu / 3);
        ok = true;
        if (gain < 1e-10) it = 99;
        break;
      }
      mu *= 10;
    }
    if (!ok) break;
  }
  return fromMotion([x[0], x[1], x[2]], x[3], x[4]);
}
/**
 * True if most of these matched directions are explained by one homography (a flat face seen twice): then the
 * eight-point essential matrix is ambiguous. RANSAC on four points, refitted.
 */
function flat(p: [number, number][], q: [number, number][], tol: number): boolean {
  if (p.length < 12) return false;
  const fit = (idx: number[]) => {
    const A: number[] = [];
    for (const i of idx) {
      const [X, Y] = p[i],
        [u, v] = q[i];
      A.push(-X, -Y, -1, 0, 0, 0, u * X, u * Y, u, 0, 0, 0, -X, -Y, -1, v * X, v * Y, v);
    }
    return nullVector(A, idx.length * 2, 9);
  };
  const err = (H: number[], i: number) => {
    const [X, Y] = p[i],
      z = H[6] * X + H[7] * Y + H[8];
    return Math.hypot((H[0] * X + H[1] * Y + H[2]) / z - q[i][0], (H[3] * X + H[4] * Y + H[5]) / z - q[i][1]);
  };
  let best = 0;
  for (let it = 0; it < 300; it++) {
    const pick = new Set<number>();
    while (pick.size < 4) pick.add(Math.floor(rnd() * p.length));
    const H = fit([...pick]),
      n = p.reduce((a, _, i) => a + (err(H, i) < tol * 2 ? 1 : 0), 0);
    if (n > best) best = n;
  }
  return best > 0.8 * p.length;
}
/**
 * The homography best fitting matched directions (q ~ H p), by RANSAC on four points then refitted to all that fit;
 * with which ones fit.
 */
export function homography(p: [number, number][], q: [number, number][], tol: number): { H: M3; in: boolean[] } | null {
  if (p.length < 8) return null;
  const fit = (idx: number[]) => {
    const A: number[] = [];
    for (const i of idx) {
      const [X, Y] = p[i],
        [u, v] = q[i];
      A.push(-X, -Y, -1, 0, 0, 0, u * X, u * Y, u, 0, 0, 0, -X, -Y, -1, v * X, v * Y, v);
    }
    return nullVector(A, idx.length * 2, 9) as M3;
  };
  const err = (H: number[], i: number) => {
    const [X, Y] = p[i],
      z = H[6] * X + H[7] * Y + H[8];
    return Math.hypot((H[0] * X + H[1] * Y + H[2]) / z - q[i][0], (H[3] * X + H[4] * Y + H[5]) / z - q[i][1]);
  };
  let best: number[] | null = null,
    bestN = 0;
  for (let it = 0; it < 300; it++) {
    const pick = new Set<number>();
    while (pick.size < 4) pick.add(Math.floor(rnd() * p.length));
    const H = fit([...pick]),
      n = p.reduce((a, _, i) => a + (err(H, i) < tol * 2 ? 1 : 0), 0);
    if (n > bestN) [bestN, best] = [n, [...pick]];
  }
  if (!best) return null;
  let H = fit(best);
  for (let round = 0; round < 2; round++) {
    const idx = p.map((_, i) => i).filter(i => err(H, i) < tol * 2);
    if (idx.length < 4) return null;
    H = fit(idx);
  }
  return { H, in: p.map((_, i) => err(H, i) < tol * 2) };
}
/**
 * The motions a homography between two views of a flat face can come from (Faugeras' decomposition): up to eight,
 * each R and a unit t with x₂ ~ R x₁ + t·(depth scale); the caller keeps those that put the face in front of both.
 */
export function motionsFromHomography(H0: M3): { R: M3; t: V3 }[] {
  const { s: d, V } = svd(H0, 3, 3),
    col = (j: number): V3 => [V[j], V[3 + j], V[6 + j]];
  if (!(d[2] > 1e-12) || d[0] / d[1] < 1.00001 || d[1] / d[2] < 1.00001) return [];
  const Uc = [0, 1, 2].map(j => {
      const v = col(j);
      return [0, 1, 2].map(r => (H0[r * 3] * v[0] + H0[r * 3 + 1] * v[1] + H0[r * 3 + 2] * v[2]) / d[j]);
    }),
    U: M3 = [Uc[0][0], Uc[1][0], Uc[2][0], Uc[0][1], Uc[1][1], Uc[2][1], Uc[0][2], Uc[1][2], Uc[2][2]],
    Vm: M3 = [V[0], V[1], V[2], V[3], V[4], V[5], V[6], V[7], V[8]],
    sg = det(U) * det(Vm),
    [d1, d2, d3] = d,
    a1 = Math.sqrt((d1 * d1 - d2 * d2) / (d1 * d1 - d3 * d3)),
    a3 = Math.sqrt((d2 * d2 - d3 * d3) / (d1 * d1 - d3 * d3)),
    x1 = [a1, a1, -a1, -a1],
    x3 = [a3, -a3, a3, -a3],
    out: { R: M3; t: V3 }[] = [];
  const build = (Rp: M3, tp: V3) => {
    const R = mul(U, mul(Rp, tr(Vm))).map(x => x * sg) as M3,
      t = [0, 1, 2].map(r => U[r * 3] * tp[0] + U[r * 3 + 1] * tp[1] + U[r * 3 + 2] * tp[2]),
      n = Math.hypot(...t);
    if (n > 1e-12) out.push({ R: nearestRotation(R), t: [t[0] / n, t[1] / n, t[2] / n] });
  };
  const sth = Math.sqrt((d1 * d1 - d2 * d2) * (d2 * d2 - d3 * d3)) / ((d1 + d3) * d2),
    cth = (d2 * d2 + d1 * d3) / ((d1 + d3) * d2),
    sths = [sth, -sth, -sth, sth];
  for (let i = 0; i < 4; i++)
    build([cth, 0, -sths[i], 0, 1, 0, sths[i], 0, cth], [x1[i] * (d1 - d3), 0, -x3[i] * (d1 - d3)]);
  const sph = Math.sqrt((d1 * d1 - d2 * d2) * (d2 * d2 - d3 * d3)) / ((d1 - d3) * d2),
    cph = (d1 * d3 - d2 * d2) / ((d1 - d3) * d2),
    sphs = [sph, -sph, -sph, sph];
  for (let i = 0; i < 4; i++)
    build([cph, 0, sphs[i], 0, -1, 0, sphs[i], 0, -cph], [x1[i] * (d1 + d3), 0, x3[i] * (d1 + d3)]);
  return out;
}
/** How many matched directions a motion (x₂ ~ R x₁ + t) puts in front of both cameras. */
export function inFront(R: M3, t: V3, p: [number, number][], q: [number, number][]): number {
  let n = 0;
  const I: M3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  for (let k = 0; k < p.length; k++) {
    const X = triangulate([
      { x: p[k], R: I, t: [0, 0, 0] },
      { x: q[k], R, t },
    ]);
    if (!X || X[2] <= 0) continue;
    if (R[6] * X[0] + R[7] * X[1] + R[8] * X[2] + t[2] > 0) n++;
  }
  return n;
}
/** The point seen along every given line of sight (normalised directions and camera places), by least squares. */
export function triangulate(obs: { x: [number, number]; R: M3; t: V3 }[]): V3 | null {
  const A: number[] = [];
  for (const o of obs) {
    // x × (R X + t) = 0, two rows
    const [u, v] = o.x,
      R = o.R,
      t = o.t;
    A.push(u * R[6] - R[0], u * R[7] - R[1], u * R[8] - R[2], u * t[2] - t[0]);
    A.push(v * R[6] - R[3], v * R[7] - R[4], v * R[8] - R[5], v * t[2] - t[1]);
  }
  const X = nullVector(A, A.length / 4, 4);
  if (Math.abs(X[3]) < 1e-12) return null;
  return [X[0] / X[3], X[1] / X[3], X[2] / X[3]];
}
const depth = (R: M3, t: V3, X: V3) => R[6] * X[0] + R[7] * X[1] + R[8] * X[2] + t[2];
/** The camera motion in E: of the four it could be, the one with the spots in front of both cameras. */
export function motion(E: M3, p: [number, number][], q: [number, number][]): { R: M3; t: V3; n: number } | null {
  const { U, V } = svd3(E);
  if (!U) return null;
  let Uu = U,
    Vv = V;
  if (det(Uu) < 0) Uu = Uu.map((x, i) => (i % 3 === 2 ? -x : x));
  if (det(Vv) < 0) Vv = Vv.map((x, i) => (i % 3 === 2 ? -x : x));
  const W = [0, -1, 0, 1, 0, 0, 0, 0, 1],
    R1 = mul(mul(Uu, W), tr(Vv)),
    R2 = mul(mul(Uu, tr(W)), tr(Vv)),
    u3: V3 = [Uu[2], Uu[5], Uu[8]],
    I: M3 = [1, 0, 0, 0, 1, 0, 0, 0, 1],
    z: V3 = [0, 0, 0];
  let best: { R: M3; t: V3; n: number } | null = null;
  for (const R of [R1, R2])
    for (const sg of [1, -1]) {
      const t = u3.map(x => x * sg) as V3;
      let n = 0;
      for (let i = 0; i < p.length; i += Math.max(1, Math.floor(p.length / 200))) {
        const X = triangulate([
          { x: p[i], R: I, t: z },
          { x: q[i], R, t },
        ]);
        if (X && X[2] > 0 && depth(R, t, X) > 0) n++;
      }
      if (!best || n > best.n) best = { R, t, n };
    }
  return best;
}
const det = (A: M3) =>
  A[0] * (A[4] * A[8] - A[5] * A[7]) - A[1] * (A[3] * A[8] - A[5] * A[6]) + A[2] * (A[3] * A[7] - A[4] * A[6]);

/** A camera's place from spots it sees that are already in 3D (DLT on six, RANSAC, then refined). */
function placeFrom(x: [number, number][], X: V3[], tol: number): { R: M3; t: V3; in: boolean[] } | null {
  if (x.length < 8) return null;
  const fit = (idx: number[]) => {
    const A: number[] = [];
    for (const i of idx) {
      const [u, v] = x[i],
        P = X[i];
      A.push(P[0], P[1], P[2], 1, 0, 0, 0, 0, -u * P[0], -u * P[1], -u * P[2], -u);
      A.push(0, 0, 0, 0, P[0], P[1], P[2], 1, -v * P[0], -v * P[1], -v * P[2], -v);
    }
    const m = nullVector(A, A.length / 12, 12),
      M: M3 = [m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]];
    // the left 3 × 3 is the rotation times some scale (perhaps negative): take the scale out
    const s = Math.cbrt(det(M));
    if (!Number.isFinite(s) || Math.abs(s) < 1e-12) return null;
    const R = nearestRotation(M.map(v => v / s)),
      t: V3 = [m[3] / s, m[7] / s, m[11] / s];
    return det(R) > 0 ? { R, t } : null;
  };
  const err = (c: { R: M3; t: V3 }, i: number) => {
    const P = X[i],
      R = c.R,
      zc = R[6] * P[0] + R[7] * P[1] + R[8] * P[2] + c.t[2];
    if (zc <= 0) return Infinity;
    const u = (R[0] * P[0] + R[1] * P[1] + R[2] * P[2] + c.t[0]) / zc,
      v = (R[3] * P[0] + R[4] * P[1] + R[5] * P[2] + c.t[1]) / zc;
    return Math.hypot(u - x[i][0], v - x[i][1]);
  };
  let best: { R: M3; t: V3; in: boolean[]; n: number } | null = null;
  for (let it = 0; it < 400; it++) {
    const pick = new Set<number>();
    while (pick.size < 6) pick.add(Math.floor(rnd() * x.length));
    const c = fit([...pick]);
    if (!c) continue;
    const inl = x.map((_, i) => err(c, i) < tol),
      n = inl.filter(Boolean).length;
    if (!best || n > best.n) best = { ...c, in: inl, n };
  }
  if (!best || best.n < 8) return null;
  // refit on all that agree (the bundle adjustment that follows does the fine work)
  const ii = best.in.map((v, i) => (v ? i : -1)).filter(i => i >= 0),
    c = fit(ii) ?? best;
  return { R: c.R, t: c.t, in: x.map((_, i) => err(c, i) < tol) };
}

/** How far (in direction units) a spot lands from where it was seen. */
function reproj(c: { R: M3; t: V3 }, x: [number, number], P: V3) {
  const R = c.R,
    z = R[6] * P[0] + R[7] * P[1] + R[8] * P[2] + c.t[2];
  if (z <= 0) return Infinity;
  return Math.hypot(
    (R[0] * P[0] + R[1] * P[1] + R[2] * P[2] + c.t[0]) / z - x[0],
    (R[3] * P[0] + R[4] * P[1] + R[5] * P[2] + c.t[1]) / z - x[1],
  );
}
/** A camera's place made to fit its spots best (Levenberg–Marquardt, misfits counting less the worse they are). */
function refinePose(R0: M3, t0: V3, xs: [number, number][], Xs: V3[], tol: number): { R: M3; t: V3; in: boolean[] } {
  let v = [...unrodrigues(R0), ...t0],
    mu = 1e-3;
  const c2 = tol * tol;
  const res = (q: number[]) => {
    const c = { R: rodrigues([q[0], q[1], q[2]]), t: [q[3], q[4], q[5]] as V3 };
    return xs.map((x, i) => Math.sqrt(Math.log(1 + Math.min(1e6, reproj(c, x, Xs[i]) ** 2) / c2)));
  };
  const cost = (q: number[]) => res(q).reduce((a, r) => a + r * r, 0);
  let c = cost(v);
  for (let it = 0; it < 40; it++) {
    const r0 = res(v),
      J = v.map((_, j) => {
        const a = v.slice(),
          b = v.slice(),
          h = j < 3 ? 1e-6 : 1e-6 * (1 + Math.abs(v[j]));
        a[j] += h;
        b[j] -= h;
        const ra = res(a),
          rb = res(b);
        return ra.map((x, i) => (x - rb[i]) / (2 * h));
      });
    const A = new Float64Array(36),
      g = new Float64Array(6);
    for (let a = 0; a < 6; a++) {
      for (let i = 0; i < r0.length; i++) g[a] += J[a][i] * r0[i];
      for (let b = 0; b < 6; b++) for (let i = 0; i < r0.length; i++) A[a * 6 + b] += J[a][i] * J[b][i];
    }
    let ok = false;
    for (let tries = 0; tries < 8; tries++) {
      const M = A.slice();
      for (let j = 0; j < 6; j++) M[j * 7] += mu * (A[j * 7] + 1e-12);
      const d = cholSolve(
        M,
        g.map(x => -x),
        6,
      );
      if (!d) {
        mu *= 10;
        continue;
      }
      const vn = v.map((x, j) => x + d[j]),
        cn = cost(vn);
      if (cn < c) {
        const gain = (c - cn) / c;
        [v, c] = [vn, cn];
        mu = Math.max(1e-9, mu / 3);
        ok = true;
        if (gain < 1e-10) it = 99;
        break;
      }
      mu *= 10;
    }
    if (!ok) break;
  }
  const R = rodrigues([v[0], v[1], v[2]]),
    t = [v[3], v[4], v[5]] as V3;
  return { R, t, in: xs.map((x, i) => reproj({ R, t }, x, Xs[i]) < tol) };
}

/**
 * A camera's place from spots that lie on (or near) one flat face, where the general method can't work: the face's
 * own flat coordinates, a homography from them to the photo (RANSAC on four), and the place read from it (as the
 * mat's calibration does).
 */
function placeFlat(x: [number, number][], X: V3[], tol: number): { R: M3; t: V3; in: boolean[] } | null {
  if (x.length < 8) return null;
  const c = [0, 1, 2].map(k => X.reduce((a, p) => a + p[k], 0) / X.length),
    cov = new Array(9).fill(0);
  for (const p of X)
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) cov[a * 3 + b] += (p[a] - c[a]) * (p[b] - c[b]);
  const { V } = svd(cov, 3, 3),
    e1 = [V[0], V[3], V[6]],
    e2 = [V[1], V[4], V[7]],
    n = cross(e1, e2),
    uv = X.map(p => {
      const d = [p[0] - c[0], p[1] - c[1], p[2] - c[2]];
      return [d[0] * e1[0] + d[1] * e1[1] + d[2] * e1[2], d[0] * e2[0] + d[1] * e2[1] + d[2] * e2[2]];
    });
  const fit = (idx: number[]) => {
    const A: number[] = [];
    for (const i of idx) {
      const [U, W] = uv[i],
        [a, b] = x[i];
      A.push(-U, -W, -1, 0, 0, 0, a * U, a * W, a, 0, 0, 0, -U, -W, -1, b * U, b * W, b);
    }
    return nullVector(A, idx.length * 2, 9);
  };
  const herr = (H: number[], i: number) => {
    const [U, W] = uv[i],
      z = H[6] * U + H[7] * W + H[8];
    return Math.hypot((H[0] * U + H[1] * W + H[2]) / z - x[i][0], (H[3] * U + H[4] * W + H[5]) / z - x[i][1]);
  };
  let best: { H: number[]; n: number } | null = null;
  for (let it = 0; it < 300; it++) {
    const pick = new Set<number>();
    while (pick.size < 4) pick.add(Math.floor(rnd() * x.length));
    const H = fit([...pick]),
      k = x.reduce((a, _, i) => a + (herr(H, i) < tol ? 1 : 0), 0);
    if (!best || k > best.n) best = { H, n: k };
  }
  if (!best || best.n < 8) return null;
  const H = fit(x.map((_, i) => i).filter(i => herr(best!.H, i) < tol));
  // [h1 h2 h3] = λ [r1 r2 t] in the face's frame (directions here, so no lens to take out)
  const h1 = [H[0], H[3], H[6]],
    h2 = [H[1], H[4], H[7]],
    h3 = [H[2], H[5], H[8]];
  let lam = 2 / (Math.hypot(...h1) + Math.hypot(...h2));
  if (h3[2] * lam < 0) lam = -lam;
  const r1 = h1.map(v => v * lam),
    r2 = h2.map(v => v * lam),
    r3 = cross(r1, r2),
    Rp = nearestRotation([r1[0], r2[0], r3[0], r1[1], r2[1], r3[1], r1[2], r2[2], r3[2]]),
    tp = h3.map(v => v * lam) as V3,
    // the face's frame to the world: columns e1, e2, n; a world point goes to the face frame by Bᵀ (X − c)
    Bt: M3 = [...e1, ...e2, ...n] as M3,
    R = mul(Rp, Bt),
    t = [0, 1, 2].map(r => tp[r] - (R[r * 3] * c[0] + R[r * 3 + 1] * c[1] + R[r * 3 + 2] * c[2])) as V3;
  return { R, t, in: x.map((xi, i) => reproj({ R, t }, xi, X[i]) < tol) };
}

/**
 * Bundle adjustment: every camera place (the first held still), every spot, and the shared focal length and lens
 * bend, so that every spot lands where it was seen. Levenberg–Marquardt with the spots eliminated (Schur complement).
 */
function bundle(
  lens: Lens,
  poses: (Placed | null)[],
  pts: V3[],
  obs: { cam: number; pt: number; x: [number, number] }[],
  iters: number,
  fixed: number,
  lensFree: boolean,
) {
  const cams = poses.map((p, i) => (p && i !== fixed ? i : -1)).filter(i => i >= 0),
    ci = new Map(cams.map((c, k) => [c, k])),
    // the focal length only: phones take the lens bend out of their photos already, and from photos of one object
    // the bend and the focal length can't be told apart reliably
    NL = lensFree ? 1 : 0,
    D = 6 * cams.length + NL;
  let L = { ...lens },
    P = poses.map(p => (p ? { r: [...p.r] as V3, t: [...p.t] as V3 } : null)),
    X = pts.map(p => [...p] as V3);
  const proj = (l: Lens, p: Placed, Xw: V3): [number, number] => {
    const R = rodrigues(p.r),
      x = R[0] * Xw[0] + R[1] * Xw[1] + R[2] * Xw[2] + p.t[0],
      y = R[3] * Xw[0] + R[4] * Xw[1] + R[5] * Xw[2] + p.t[1],
      z = R[6] * Xw[0] + R[7] * Xw[1] + R[8] * Xw[2] + p.t[2];
    if (z <= 1e-9) return [1e6, 1e6];
    const a = x / z,
      b = y / z,
      r2 = a * a + b * b,
      d = 1 + l.k1 * r2 + l.k2 * r2 * r2;
    return [l.f * a * d + l.cx, l.f * b * d + l.cy];
  };
  const huber = 3; // pixels: beyond this, misses count less (an odd bad match can't drag everything)
  const cost = (l: Lens, Ps: typeof P, Xs: V3[]) => {
    let s = 0;
    for (const o of obs) {
      const q = proj(l, Ps[o.cam]!, Xs[o.pt]),
        e = Math.hypot(q[0] - o.x[0], q[1] - o.x[1]);
      s += e < huber ? e * e : 2 * huber * e - huber * huber;
    }
    return s;
  };
  let c = cost(L, P, X),
    mu = 1e-3;
  const byPt: number[][] = X.map(() => []);
  obs.forEach((o, k) => byPt[o.pt].push(k));
  for (let it = 0; it < iters; it++) {
    const U = new Float64Array(D * D),
      gc = new Float64Array(D),
      Vb = X.map(() => new Float64Array(9)),
      gp = X.map(() => new Float64Array(3)),
      // per observation: its Jacobian block towards the cameras' unknowns (as index list + rows) and the spot (2 × 3)
      Wj: { idx: number[]; Jc: number[][]; Jp: number[][]; r: number[]; w: number }[] = [];
    for (const o of obs) {
      const p = P[o.cam]!,
        Xw = X[o.pt],
        q0 = proj(L, p, Xw),
        r = [q0[0] - o.x[0], q0[1] - o.x[1]],
        e = Math.hypot(r[0], r[1]),
        w = e < huber ? 1 : huber / e,
        idx: number[] = [],
        Jc: number[][] = [];
      const k = ci.get(o.cam);
      const d = (f: (s: number) => [number, number], h: number) => {
        const a = f(h),
          b = f(-h);
        return [(a[0] - b[0]) / (2 * h), (a[1] - b[1]) / (2 * h)];
      };
      if (k !== undefined)
        for (let j = 0; j < 6; j++) {
          idx.push(6 * k + j);
          Jc.push(
            d(
              s => {
                const q = { r: [...p.r] as V3, t: [...p.t] as V3 };
                if (j < 3) q.r[j] += s;
                else q.t[j - 3] += s;
                return proj(L, q, Xw);
              },
              j < 3 ? 1e-6 : 1e-5,
            ),
          );
        }
      if (lensFree) {
        idx.push(6 * cams.length);
        Jc.push(d(s => proj({ ...L, f: L.f + s }, p, Xw), 1e-3 * L.f));
      }
      const Jp = [0, 1, 2].map(j =>
        d(
          s => {
            const Y = [...Xw] as V3;
            Y[j] += s;
            return proj(L, p, Y);
          },
          1e-5 * (Math.abs(Xw[j]) + 1),
        ),
      );
      Wj.push({ idx, Jc, Jp, r, w });
      for (let a = 0; a < idx.length; a++) {
        gc[idx[a]] += w * (Jc[a][0] * r[0] + Jc[a][1] * r[1]);
        for (let b = 0; b < idx.length; b++) U[idx[a] * D + idx[b]] += w * (Jc[a][0] * Jc[b][0] + Jc[a][1] * Jc[b][1]);
      }
      const V = Vb[o.pt],
        g = gp[o.pt];
      for (let a = 0; a < 3; a++) {
        g[a] += w * (Jp[a][0] * r[0] + Jp[a][1] * r[1]);
        for (let b = 0; b < 3; b++) V[a * 3 + b] += w * (Jp[a][0] * Jp[b][0] + Jp[a][1] * Jp[b][1]);
      }
    }
    let improved = false;
    for (let tries = 0; tries < 8 && !improved; tries++) {
      // S = U − Σ W V⁻¹ Wᵀ, and the right-hand side likewise
      const S = U.slice(),
        rhs = gc.map(v => -v),
        Vi: M3[] = [];
      for (let j = 0; j < D; j++) S[j * D + j] += mu * (U[j * D + j] + 1e-9);
      X.forEach((_, pj) => {
        const V = Vb[pj].slice();
        for (let a = 0; a < 3; a++) V[a * 4] += mu * (Vb[pj][a * 4] + 1e-9) + 1e-12;
        const inv = inv3(Array.from(V));
        Vi.push(inv);
        const ks = byPt[pj];
        // W_k = w Jcᵀ Jp for each observation k of this spot: rows by camera unknowns, 3 columns
        const Wk = ks.map(k => {
          const o = Wj[k];
          return o.idx.map((_, a) => [0, 1, 2].map(b => o.w * (o.Jc[a][0] * o.Jp[b][0] + o.Jc[a][1] * o.Jp[b][1])));
        });
        const WVi = Wk.map(W =>
          W.map(row => [0, 1, 2].map(b => row[0] * inv[b] + row[1] * inv[3 + b] + row[2] * inv[6 + b])),
        );
        const g = gp[pj];
        ks.forEach((k, s1) => {
          const o = Wj[k];
          o.idx.forEach((ia, a) => {
            rhs[ia] += WVi[s1][a][0] * g[0] + WVi[s1][a][1] * g[1] + WVi[s1][a][2] * g[2];
            ks.forEach((k2, s2) => {
              const o2 = Wj[k2];
              o2.idx.forEach((ib, b) => {
                S[ia * D + ib] -=
                  WVi[s1][a][0] * Wk[s2][b][0] + WVi[s1][a][1] * Wk[s2][b][1] + WVi[s1][a][2] * Wk[s2][b][2];
              });
            });
          });
        });
      });
      const dc = D ? cholSolve(S, rhs, D) : new Float64Array(0);
      if (!dc) {
        mu *= 10;
        continue;
      }
      // back-substitute for the spots: dp = V⁻¹ (−g − Wᵀ dc)
      const Xn = X.map((Xw, pj) => {
        const g = gp[pj],
          b = [-g[0], -g[1], -g[2]];
        for (const k of byPt[pj]) {
          const o = Wj[k];
          o.idx.forEach((ia, a) => {
            for (let q = 0; q < 3; q++) b[q] -= o.w * (o.Jc[a][0] * o.Jp[q][0] + o.Jc[a][1] * o.Jp[q][1]) * dc[ia];
          });
        }
        const inv = Vi[pj];
        return [
          Xw[0] + inv[0] * b[0] + inv[1] * b[1] + inv[2] * b[2],
          Xw[1] + inv[3] * b[0] + inv[4] * b[1] + inv[5] * b[2],
          Xw[2] + inv[6] * b[0] + inv[7] * b[1] + inv[8] * b[2],
        ] as V3;
      });
      const Pn = P.map((p, i) => {
          const k = ci.get(i);
          if (!p || k === undefined) return p;
          return {
            r: [p.r[0] + dc[6 * k], p.r[1] + dc[6 * k + 1], p.r[2] + dc[6 * k + 2]] as V3,
            t: [p.t[0] + dc[6 * k + 3], p.t[1] + dc[6 * k + 4], p.t[2] + dc[6 * k + 5]] as V3,
          };
        }),
        Ln = lensFree ? { ...L, f: L.f + dc[6 * cams.length] } : L,
        cn = cost(Ln, Pn, Xn);
      if (cn < c) {
        const gain = (c - cn) / c;
        [L, P, X, c] = [Ln, Pn, Xn, cn];
        mu = Math.max(1e-9, mu / 3);
        improved = true;
        if (gain < 1e-9) it = iters;
      } else mu *= 10;
    }
    if (!improved) break;
  }
  return { lens: L, poses: P, pts: X };
}
const inv3 = (A: number[]): M3 => {
  const d = det(A),
    o = [
      A[4] * A[8] - A[5] * A[7],
      A[2] * A[7] - A[1] * A[8],
      A[1] * A[5] - A[2] * A[4],
      A[5] * A[6] - A[3] * A[8],
      A[0] * A[8] - A[2] * A[6],
      A[2] * A[3] - A[0] * A[5],
      A[3] * A[7] - A[4] * A[6],
      A[1] * A[6] - A[0] * A[7],
      A[0] * A[4] - A[1] * A[3],
    ];
  return o.map(x => x / d);
};

/**
 * Places every photo's camera from matched points. lens0 is the first guess (from the photo's own record of its
 * lens, or a typical phone). onProgress gets a few words and 0 to 1.
 */
export function reconstruct(feats: Features[], lens0: Lens, onProgress?: (what: string, f: number) => void): SfM {
  seed = 12345;
  const N = feats.length,
    tolDir = 2.5 / lens0.f; // agreement allowed: about 2.5 pixels
  // 1. pairs that agree with one camera motion
  // flat: most of the pair's shared spots lie on one flat face, so their motion can't be told from them alone (the
  // matches still hold; only the pair's own guess at the motion is no use)
  // moves: the motions (from a to b, x_b ~ R x_a + t, t of unit length) the pair's matches allow: one, or for a flat
  // face the two or so a homography can't choose between
  const pairs: { a: number; b: number; m: [number, number][]; flat: boolean; moves: { R: M3; t: V3 }[] }[] = [];
  const dirs = feats.map(f => Array.from({ length: f.n }, (_, i) => norm(lens0, f.xy[2 * i], f.xy[2 * i + 1])));
  // a quick look first, with each photo's strongest points only, to find which photos overlap at all
  const few = feats.map(f => ({
    xy: f.xy.subarray(0, 300),
    desc: f.desc.subarray(0, 150 * 128),
    n: Math.min(150, f.n),
  }));
  const quick: { a: number; b: number; n: number }[] = [];
  for (let a = 0; a < N; a++) {
    onProgress?.('Matching photos', (0.3 * a) / N);
    for (let b = a + 1; b < N; b++) quick.push({ a, b, n: match(few[a], few[b]).length });
  }
  // then properly, for each photo's best few partners
  const todo = new Set<string>();
  for (let c = 0; c < N; c++)
    quick
      .filter(q => q.a === c || q.b === c)
      .sort((x, y) => y.n - x.n)
      .slice(0, 10)
      .forEach(q => q.n >= 3 && todo.add(`${q.a},${q.b}`));
  let done = 0;
  for (const key of todo) {
    const [a, b] = key.split(',').map(Number);
    {
      onProgress?.('Matching photos', 0.3 + (0.7 * done++) / todo.size);
      const m = match(feats[a], feats[b]);
      if (m.length < 20) continue;
      const E = essential(
        m.map(([i]) => dirs[a][i]),
        m.map(([, j]) => dirs[b][j]),
        tolDir,
      );
      if (!E) continue;
      const kept = m.filter((_, k) => E.in[k]);
      const Pa = kept.map(([i]) => dirs[a][i]),
        Pb = kept.map(([, j]) => dirs[b][j]),
        isFlat = flat(Pa, Pb, tolDir),
        moves: { R: M3; t: V3 }[] = [];
      if (!isFlat) {
        const mo = motion(E.E, Pa, Pb);
        if (mo) moves.push({ R: mo.R, t: mo.t });
      } else {
        const Hf = homography(Pa, Pb, tolDir);
        if (Hf) {
          const pa = Pa.filter((_, k) => Hf.in[k]),
            pb = Pb.filter((_, k) => Hf.in[k]),
            all = motionsFromHomography(Hf.H).map(mv => ({ ...mv, n: inFront(mv.R, mv.t, pa, pb) })),
            most = Math.max(0, ...all.map(mv => mv.n));
          for (const mv of all) if (mv.n >= 0.9 * most && mv.n >= 0.8 * pa.length) moves.push({ R: mv.R, t: mv.t });
        }
      }
      (globalThis as any).__sfmLog?.('pair', { a, b, m: m.length, kept: kept.length, flat: isFlat, moves });
      if (kept.length >= 20) pairs.push({ a, b, m: kept, flat: isFlat, moves });
    }
  }
  if (!pairs.length)
    throw new Error(
      "The photos don't share enough markings to be matched. Try the mat, or an object with more pattern on it.",
    );
  // 2. tracks: union of (photo, point)
  const base = feats.map((_, i) => feats.slice(0, i).reduce((s, f) => s + f.n, 0)),
    total2 = base[N - 1] + feats[N - 1].n,
    parent = new Int32Array(total2).map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  for (const p of pairs) for (const [i, j] of p.m) parent[find(base[p.a] + i)] = find(base[p.b] + j);
  const groups = new Map<number, { cam: number; f: number }[]>();
  for (let c = 0; c < N; c++)
    for (let f = 0; f < feats[c].n; f++) {
      const r = find(base[c] + f),
        g = groups.get(r);
      if (g) g.push({ cam: c, f });
      else groups.set(r, [{ cam: c, f }]);
    }
  // a track seen twice in one photo is muddled there: keep it, without that photo's sightings
  const tracks = [...groups.values()]
    .map(g => {
      const count = new Map<number, number>();
      for (const o of g) count.set(o.cam, (count.get(o.cam) ?? 0) + 1);
      return g.filter(o => count.get(o.cam) === 1);
    })
    .filter(g => g.length >= 2);
  const tlog = (globalThis as any).__sfmLog as ((what: string, d: any) => void) | undefined;
  if (tlog) {
    const hist = new Array(8).fill(0);
    for (const g of tracks) hist[Math.min(7, g.length)]++;
    tlog('tracks', { hist, pairs: pairs.length, matched: pairs.reduce((a, p) => a + p.m.length, 0) });
  }
  type State = { poses: (Placed | null)[]; Rm: (M3 | null)[]; pts: V3[]; ptOf: Map<number, number>; lens: Lens };
  /**
   * Builds one set of placed cameras and spots. avoid: photos not to start from (already placed in an earlier set).
   * init: carry on from a set already made (after joining two).
   */
  const solve = (avoid: Set<number>, init: State | null, forced?: { a: number; b: number; R: M3; t: V3 }) => {
    // 3. the starting pair: many matches, and a wide enough angle between the cameras
    const poses: (Placed | null)[] = init ? init.poses.slice() : Array(N).fill(null),
      Rm: (M3 | null)[] = init ? init.Rm.slice() : Array(N).fill(null);
    const ranked = [...pairs].sort((x, y) => y.m.length - x.m.length);
    // how well each photo connects to the rest: the photos it shares many matches with, and theirs in turn
    const reach = Array(N).fill(0);
    {
      const nb: number[][] = Array.from({ length: N }, () => []);
      for (const p of pairs)
        if (p.m.length >= 30) {
          nb[p.a].push(p.b);
          nb[p.b].push(p.a);
        }
      for (let c = 0; c < N; c++) {
        const seen = new Set<number>([c]);
        let front = [c];
        for (let hop = 0; hop < 3; hop++) {
          const next: number[] = [];
          for (const f of front) for (const g of nb[f]) if (!seen.has(g)) (seen.add(g), next.push(g));
          front = next;
        }
        reach[c] = seen.size;
      }
    }
    let start: { a: number; b: number; R: M3; t: V3 } | null = forced ?? null,
      startScore = 0,
      flatBest: { p: (typeof pairs)[number]; score: number } | null = null;
    for (const p of init || forced ? [] : ranked.filter(q => !avoid.has(q.a) && !avoid.has(q.b)).slice(0, 40)) {
      const P1 = p.m.map(([i]) => dirs[p.a][i]),
        P2 = p.m.map(([, j]) => dirs[p.b][j]),
        E = essential(P1, P2, tolDir);
      if (!E) continue;
      const mo = motion(E.E, P1, P2);
      if (!mo) continue;
      // the median angle between the two lines of sight to each spot
      const angs: number[] = [];
      const C2 = [
        -(mo.R[0] * mo.t[0] + mo.R[3] * mo.t[1] + mo.R[6] * mo.t[2]),
        -(mo.R[1] * mo.t[0] + mo.R[4] * mo.t[1] + mo.R[7] * mo.t[2]),
        -(mo.R[2] * mo.t[0] + mo.R[5] * mo.t[1] + mo.R[8] * mo.t[2]),
      ];
      for (let k = 0; k < P1.length; k += 3) {
        const X = triangulate([
          { x: P1[k], R: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [0, 0, 0] },
          { x: P2[k], R: mo.R, t: mo.t },
        ]);
        if (!X) continue;
        const a = X,
          b = [X[0] - C2[0], X[1] - C2[1], X[2] - C2[2]],
          c = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (Math.hypot(...a) * Math.hypot(...b));
        angs.push(Math.acos(Math.max(-1, Math.min(1, c))));
      }
      angs.sort((x, y) => x - y);
      const med = angs[Math.floor(angs.length / 2)] ?? 0;
      // enough angle to judge depth, and as many shared points as possible
      // and in the best-connected part of the photos, so the rest can be reached from it
      const deg = (med * 180) / Math.PI,
        score =
          deg < 3
            ? 0
            : Math.min(deg, 20) * Math.sqrt(E.in.filter(Boolean).length) * Math.sqrt(Math.min(reach[p.a], reach[p.b]));
      // a pair whose shared spots all lie on one flat face (a patterned table) allows two motions; kept aside, and
      // only used if there is nothing better (both are then tried)
      if (p.flat) {
        if (p.moves.length && score > (flatBest?.score ?? 0)) flatBest = { p, score };
        continue;
      }
      if (score > startScore) {
        startScore = score;
        start = { a: p.a, b: p.b, R: mo.R, t: mo.t };
      }
    }
    if (!start && !init) {
      if (flatBest) throw Object.assign(new Error('flat start'), { flat: flatBest.p });
      throw new Error('No two photos are far enough apart to judge depth from. Walk further round between photos.');
    }
    const log = (globalThis as any).__sfmLog as ((what: string, d: any) => void) | undefined; // test bench only
    if (start) {
      log?.('start', { a: start.a, b: start.b, R: start.R, t: start.t, pairs: pairs.length, tracks: tracks.length });
      const I: M3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
      poses[start.a] = { r: [0, 0, 0], t: [0, 0, 0] };
      Rm[start.a] = I;
      poses[start.b] = { r: unrodrigues(start.R), t: start.t };
      Rm[start.b] = start.R;
    }
    // the camera held still while everything is refined
    const anchor = start ? start.a : poses.findIndex(Boolean);
    let lens = init ? { ...init.lens } : { ...lens0 };
    const pts: V3[] = init ? init.pts.slice() : [],
      ptOf = init ? new Map(init.ptOf) : new Map<number, number>(); // track → spot
    const tri = () => {
      tracks.forEach((g, ti) => {
        if (ptOf.has(ti)) return;
        const seen = g.filter(o => poses[o.cam]);
        if (seen.length < 2) return;
        const ob = seen.map(o => ({
          x: norm(lens, feats[o.cam].xy[2 * o.f], feats[o.cam].xy[2 * o.f + 1]),
          R: Rm[o.cam]!,
          t: poses[o.cam]!.t,
        }));
        const X = triangulate(ob);
        if (!X || ob.some(o => depth(o.R, o.t, X) <= 0)) return;
        // a wide enough angle, and every line of sight close to it
        const ok = ob.every(o => {
          const zc = depth(o.R, o.t, X),
            u = (o.R[0] * X[0] + o.R[1] * X[1] + o.R[2] * X[2] + o.t[0]) / zc,
            v = (o.R[3] * X[0] + o.R[4] * X[1] + o.R[5] * X[2] + o.t[1]) / zc;
          return Math.hypot(u - o.x[0], v - o.x[1]) < tolDir * 2;
        });
        if (!ok) return;
        // and seen from directions at least 2° apart, or its depth is a guess
        const dirsTo = ob.map(o => {
          const C = [0, 1, 2].map(k => -(o.R[k] * o.t[0] + o.R[3 + k] * o.t[1] + o.R[6 + k] * o.t[2])),
            d = [X[0] - C[0], X[1] - C[1], X[2] - C[2]],
            n = Math.hypot(d[0], d[1], d[2]);
          return [d[0] / n, d[1] / n, d[2] / n];
        });
        let widest = 1;
        for (let a = 0; a < dirsTo.length; a++)
          for (let b = a + 1; b < dirsTo.length; b++)
            widest = Math.min(
              widest,
              dirsTo[a][0] * dirsTo[b][0] + dirsTo[a][1] * dirsTo[b][1] + dirsTo[a][2] * dirsTo[b][2],
            );
        if (widest > Math.cos((2 * Math.PI) / 180)) return;
        ptOf.set(ti, pts.length);
        pts.push(X);
      });
    };
    tri();
    // 4. the rest, one at a time: always the one that sees the most spots already in 3D. One that can't be placed yet
    // is tried again once more spots are in 3D.
    const tried = new Map<number, number>();
    const placeMore = (label: string) => {
      for (let guard = 0; guard < N * 3; guard++) {
        let bestCam = -1,
          bestN = 0;
        for (let c = 0; c < N; c++) {
          if (poses[c]) continue;
          let n = 0;
          tracks.forEach((g, ti) => ptOf.has(ti) && g.some(o => o.cam === c) && n++);
          // worth a try if never tried, or if it now sees half as many again as when it last failed
          if (n > bestN && n >= (tried.get(c) ?? 0) * 1.5) [bestN, bestCam] = [n, c];
        }
        if (bestCam < 0 || bestN < 6) {
          if (log)
            for (let c = 0; c < N; c++)
              if (!poses[c]) {
                let n = 0,
                  seen2 = 0;
                tracks.forEach((g, ti) => {
                  if (!g.some(o => o.cam === c)) return;
                  if (ptOf.has(ti)) n++;
                  else if (g.filter(o => poses[o.cam]).length >= 1) seen2++;
                });
                log('stall', { cam: c, n, seen2, partner: partnerMatches(c) });
              }
          break;
        }
        onProgress?.(label, poses.filter(Boolean).length / N);
        const xs: [number, number][] = [],
          Xs: V3[] = [];
        tracks.forEach((g, ti) => {
          const o = g.find(q => q.cam === bestCam);
          if (!o || !ptOf.has(ti)) return;
          xs.push(norm(lens, feats[bestCam].xy[2 * o.f], feats[bestCam].xy[2 * o.f + 1]));
          Xs.push(pts[ptOf.get(ti)!]);
        });
        // two ways to place it: from the spots already in 3D, or from how it moved relative to its best-matched placed
        // neighbour (scaled by the spots). Each refined, then judged: it has to fit enough spots, most of those it sees,
        // and agree with its matches to its placed neighbours. A place fitted to few spots needs strong agreement.
        let pl: { R: M3; t: V3; in: boolean[] } | null = null;
        for (const c of [
          placeFrom(xs, Xs, tolDir * 2),
          placeFlat(xs, Xs, tolDir * 2),
          ...fromPartner(bestCam),
          nearest(bestCam),
        ]) {
          if (!c) continue;
          const r = refinePose(c.R, c.t, xs, Xs, tolDir * 2),
            good = r.in.filter(Boolean).length,
            agree = agreement(bestCam, r.R, r.t),
            strong =
              (good >= 12 && good >= 0.7 * xs.length && agree >= 0.6) ||
              (good >= 8 && agree >= 0.9 && partnerMatches(bestCam) >= 40);
          log?.('place', { cam: bestCam, n: xs.length, good, agree, R: r.R, t: r.t, points: pts.length, strong });
          if (strong && (!pl || good > pl.in.filter(Boolean).length)) pl = r;
        }
        if (!pl) {
          tried.set(bestCam, bestN);
          continue;
        }
        poses[bestCam] = { r: unrodrigues(pl.R), t: pl.t };
        Rm[bestCam] = pl.R;
        tri();
        // every few cameras, settle everything together
        const n = poses.filter(Boolean).length;
        if (n % 3 === 0) settle(false, 5);
      }
    };
    placeMore('Placing cameras');
    // 4b. Photos whose matches run only to their neighbours (short tracks, few spots in 3D yet): each placed neighbour
    // it matches well says which way it turned and which direction it lies in from there; two such directions, from
    // two neighbours, cross at where it is. Then the spots it shares get into 3D and the usual way carries on.
    let lastWhy = '';
    for (let round = 0; round < N; round++) {
      const order = [...Array(N).keys()]
        .filter(c => !poses[c])
        .map(c => ({
          c,
          m: pairs
            .filter(p => (p.a === c && poses[p.b]) || (p.b === c && poses[p.a]))
            .reduce((a, p) => a + p.m.length, 0),
        }))
        .filter(o => o.m >= 40)
        .sort((x, y) => y.m - x.m);
      let placed = false;
      for (const { c } of order) {
        const pl = fromTwo(c) ?? fromOneScaled(c);
        if (!pl) {
          log?.('twofail', { cam: c, why: lastWhy });
          continue;
        }
        const agree = agreement(c, pl.R, pl.t);
        log?.('two', { cam: c, agree, R: pl.R, t: pl.t });
        if (agree < 0.7) continue;
        poses[c] = { r: unrodrigues(pl.R), t: pl.t };
        Rm[c] = pl.R;
        tri();
        placed = true;
        break;
      }
      if (!placed) break;
      settle(false, 5);
      tried.clear();
      placeMore('Placing cameras');
    }
    /**
     * Camera c's place from its two best-matched placed neighbours: the turn from each (they must agree), and the
     * point nearest both lines along which it lies from them. Null when the lines are too nearly parallel to cross
     * cleanly, or cross behind either neighbour.
     */
    /** A pair's motions as seen from camera `from` to the other (x_other ~ R x_from + t). */
    function movesFrom(p: (typeof pairs)[number], from: number): { R: M3; t: V3 }[] {
      if (from === p.a) return p.moves;
      return p.moves.map(({ R, t }) => {
        const Rt = tr(R);
        return {
          R: Rt,
          t: [0, 1, 2].map(r => -(Rt[r * 3] * t[0] + Rt[r * 3 + 1] * t[1] + Rt[r * 3 + 2] * t[2])) as V3,
        };
      });
    }
    /**
     * Camera c's place from its best-matched placed neighbour alone: the turn and the direction from the matches, and
     * how far along that direction from the few spots already in 3D that it sees (each spot gives its own answer;
     * the middle one is taken, and most of the spots must then fit).
     */
    function fromOneScaled(c: number): { R: M3; t: V3 } | null {
      const xs: [number, number][] = [],
        Xs: V3[] = [];
      tracks.forEach((g, ti) => {
        const o = g.find(q => q.cam === c);
        if (!o || !ptOf.has(ti)) return;
        xs.push(dirs[c][o.f]);
        Xs.push(pts[ptOf.get(ti)!]);
      });
      if (xs.length < 3) return null;
      let best: { R: M3; t: V3; fit: number } | null = null;
      const cands = pairs
        .filter(p => ((p.a === c && poses[p.b]) || (p.b === c && poses[p.a])) && p.m.length >= 30)
        .sort((x, y) => y.m.length - x.m.length)
        .slice(0, 2);
      for (const cand of cands) {
        const other = cand.a === c ? cand.b : cand.a,
          Ro = Rm[other]!,
          to = poses[other]!.t;
        for (const mo of movesFrom(cand, other)) {
          const R = mul(mo.R, Ro),
            t0 = [0, 1, 2].map(r => mo.R[r * 3] * to[0] + mo.R[r * 3 + 1] * to[1] + mo.R[r * 3 + 2] * to[2]) as V3;
          const each = xs
            .map((x, i) => {
              const X = Xs[i],
                Y = [0, 1, 2].map(r => R[r * 3] * X[0] + R[r * 3 + 1] * X[1] + R[r * 3 + 2] * X[2] + t0[r]);
              let num = 0,
                den = 0;
              for (const [a, b] of [
                [0, 2],
                [1, 2],
              ]) {
                const rowY = Y[a] - x[a] * Y[b],
                  rowT = mo.t[a] - x[a] * mo.t[b];
                num -= rowY * rowT;
                den += rowT * rowT;
              }
              return den > 0 ? num / den : NaN;
            })
            .filter(v => v > 0)
            .sort((a, b) => a - b);
          if (each.length < 3) continue;
          const sc = each[each.length >> 1],
            t = [t0[0] + sc * mo.t[0], t0[1] + sc * mo.t[1], t0[2] + sc * mo.t[2]] as V3,
            fit = xs.filter((x, i) => reproj({ R, t }, x, Xs[i]) < tolDir * 2).length;
          if (!best || fit > best.fit) best = { R, t, fit };
        }
      }
      if (!best || best.fit < Math.max(3, 0.7 * xs.length)) {
        lastWhy += `onefit(${best?.fit ?? 0}/${xs.length}) `;
        return null;
      }
      return { R: best.R, t: best.t };
    }
    function fromTwo(c: number): { R: M3; t: V3 } | null {
      const cands = pairs
        .filter(p => ((p.a === c && poses[p.b]) || (p.b === c && poses[p.a])) && p.m.length >= 20)
        .sort((x, y) => y.m.length - x.m.length)
        .slice(0, 4);
      const seen: { R: M3; C: V3; d: V3; from: number }[] = [];
      for (const cand of cands) {
        const other = cand.a === c ? cand.b : cand.a,
          Ro = Rm[other]!,
          to = poses[other]!.t,
          Co = [0, 1, 2].map(k => -(Ro[k] * to[0] + Ro[3 + k] * to[1] + Ro[6 + k] * to[2])) as V3;
        if (!cand.moves.length) lastWhy += `nomove(${cand.m.length}) `;
        for (const mo of movesFrom(cand, other)) {
          // the new camera's centre as the partner sees it: −Rᵀt, then into the world
          const b = [0, 1, 2].map(k => -(mo.R[k] * mo.t[0] + mo.R[3 + k] * mo.t[1] + mo.R[6 + k] * mo.t[2])),
            d = [0, 1, 2].map(k => Ro[k] * b[0] + Ro[3 + k] * b[1] + Ro[6 + k] * b[2]) as V3,
            n = Math.hypot(...d);
          seen.push({ R: mul(mo.R, Ro), C: Co, d: [d[0] / n, d[1] / n, d[2] / n], from: other });
        }
      }
      for (let i = 0; i < seen.length; i++)
        for (let j = i + 1; j < seen.length; j++) {
          const A = seen[i],
            B = seen[j];
          if (A.from === B.from) continue;
          // the two turns must agree (within 3°)
          const Rd = mul(A.R, tr(B.R)),
            ang = Math.acos(Math.max(-1, Math.min(1, (Rd[0] + Rd[4] + Rd[8] - 1) / 2)));
          if (ang > (3 * Math.PI) / 180) {
            lastWhy += `turn${((ang * 180) / Math.PI).toFixed(1)} `;
            continue;
          }
          // nearest points of the lines A.C + s·A.d and B.C + u·B.d
          const cosab = A.d[0] * B.d[0] + A.d[1] * B.d[1] + A.d[2] * B.d[2];
          if (Math.abs(cosab) > Math.cos((8 * Math.PI) / 180)) {
            lastWhy += 'parallel ';
            continue;
          }
          const w = [A.C[0] - B.C[0], A.C[1] - B.C[1], A.C[2] - B.C[2]],
            dA = A.d[0] * w[0] + A.d[1] * w[1] + A.d[2] * w[2],
            dB = B.d[0] * w[0] + B.d[1] * w[1] + B.d[2] * w[2],
            den = 1 - cosab * cosab,
            s = (cosab * dB - dA) / den,
            u = (dB - cosab * dA) / den;
          if (s <= 0 || u <= 0) {
            lastWhy += 'behind ';
            continue;
          }
          const C = [0, 1, 2].map(k => (A.C[k] + s * A.d[k] + B.C[k] + u * B.d[k]) / 2),
            R = A.R,
            t = [0, 1, 2].map(r => -(R[r * 3] * C[0] + R[r * 3 + 1] * C[1] + R[r * 3 + 2] * C[2])) as V3;
          return { R, t };
        }
      return null;
    }
    /**
     * How well a proposed place for camera c agrees with its matches to every placed partner: the share of matched
     * pairs that fit the motion between the two places (the worst partner with enough matches counts).
     */
    function agreement(c: number, R: M3, t: V3): number {
      let worst = 1,
        any = false;
      for (const p of pairs) {
        const other = p.a === c ? p.b : p.b === c ? p.a : -1;
        if (other < 0 || !poses[other] || p.m.length < 20) continue;
        // the motion from the other camera to this one: R Roᵀ, t − R Roᵀ to
        const Ro = Rm[other]!,
          to = poses[other]!.t,
          Rr = mul(R, tr(Ro)),
          tt = [0, 1, 2].map(r => t[r] - (Rr[r * 3] * to[0] + Rr[r * 3 + 1] * to[1] + Rr[r * 3 + 2] * to[2])) as V3,
          n = Math.hypot(...tt);
        if (n < 1e-12) continue;
        const T: M3 = [0, -tt[2] / n, tt[1] / n, tt[2] / n, 0, -tt[0] / n, -tt[1] / n, tt[0] / n, 0],
          E = mul(T, Rr);
        let ok = 0;
        for (const [i, j] of p.m) {
          const x1 = p.a === other ? dirs[other][i] : dirs[other][j],
            x2 = p.a === other ? dirs[c][j] : dirs[c][i];
          if (sampson(E, x1, x2) < (tolDir * 2) ** 2) ok++;
        }
        any = true;
        worst = Math.min(worst, ok / p.m.length);
      }
      return any ? worst : 0;
    }
    /**
     * A first guess for camera c: exactly where its best-matched placed neighbour is. Photos taken one after another
     * are close, and from there the refinement finds the place even when the spots all lie on one flat face (where the
     * direct methods can't tell).
     */
    function nearest(c: number): { R: M3; t: V3; in: boolean[] } | null {
      const cand = pairs
        .filter(p => (p.a === c && poses[p.b]) || (p.b === c && poses[p.a]))
        .sort((x, y) => y.m.length - x.m.length)[0];
      if (!cand) return null;
      const o = cand.a === c ? cand.b : cand.a;
      return { R: Rm[o]!, t: poses[o]!.t, in: [] };
    }
    /** How many matches a photo has with its best-matched placed photo. */
    function partnerMatches(c: number) {
      return Math.max(
        0,
        ...pairs.filter(p => (p.a === c && poses[p.b]) || (p.b === c && poses[p.a])).map(p => p.m.length),
      );
    }
    /** A camera's place from the motion between it and its placed partner with the most shared points. */
    function fromPartner(c: number): { R: M3; t: V3; in: boolean[] }[] {
      const cand = pairs
        .filter(p => (p.a === c && poses[p.b]) || (p.b === c && poses[p.a]))
        .sort((x, y) => y.m.length - x.m.length)[0];
      if (!cand) return [];
      const other = cand.a === c ? cand.b : cand.a,
        Ro = Rm[other]!,
        to = poses[other]!.t,
        xs: [number, number][] = [],
        Xs: V3[] = [];
      tracks.forEach((g, ti) => {
        const o = g.find(q => q.cam === c);
        if (!o || !ptOf.has(ti)) return;
        xs.push(dirs[c][o.f]);
        Xs.push(pts[ptOf.get(ti)!]);
      });
      if (xs.length < 4) return [];
      const out: { R: M3; t: V3; in: boolean[] }[] = [];
      for (const mo of movesFrom(cand, other)) {
        const R = mul(mo.R, Ro),
          t0 = [0, 1, 2].map(r => mo.R[r * 3] * to[0] + mo.R[r * 3 + 1] * to[1] + mo.R[r * 3 + 2] * to[2]) as V3;
        // the length of the step: the one that puts the known spots where the new camera sees them (least squares)
        let num = 0,
          den = 0;
        xs.forEach((x, i) => {
          const X = Xs[i],
            Y = [0, 1, 2].map(r => R[r * 3] * X[0] + R[r * 3 + 1] * X[1] + R[r * 3 + 2] * X[2] + t0[r]);
          // x × (Y + s·t) = 0, two rows linear in s
          for (const [a, b] of [
            [0, 2],
            [1, 2],
          ]) {
            const rowY = Y[a] - x[a] * Y[b],
              rowT = mo.t[a] - x[a] * mo.t[b];
            num -= rowY * rowT;
            den += rowT * rowT;
          }
        });
        if (!(den > 0)) continue;
        const sc = num / den,
          t = [t0[0] + sc * mo.t[0], t0[1] + sc * mo.t[1], t0[2] + sc * mo.t[2]] as V3;
        out.push({ R, t, in: xs.map((x, i) => reproj({ R, t }, x, Xs[i]) < tolDir * 2) });
      }
      return out;
    }
    // 5. all together, lens included; then drop spots that still miss, and once more
    function settle(lensFree: boolean, iters: number) {
      const obs: { cam: number; pt: number; x: [number, number] }[] = [];
      tracks.forEach((g, ti) => {
        const p = ptOf.get(ti);
        if (p === undefined) return;
        for (const o of g)
          if (poses[o.cam])
            obs.push({ cam: o.cam, pt: p, x: [feats[o.cam].xy[2 * o.f], feats[o.cam].xy[2 * o.f + 1]] });
      });
      const r = bundle(lens, poses, pts, obs, iters, anchor, lensFree);
      lens = r.lens;
      r.poses.forEach((p, i) => {
        poses[i] = p;
        Rm[i] = p ? rodrigues(p.r) : null;
      });
      r.pts.forEach((X, i) => (pts[i] = X));
      return obs;
    }
    onProgress?.('Refining', 0);
    settle(false, 15);
    onProgress?.('Refining', 0.4);
    // the lens is only worked out once enough photos are placed to pin it down; a wild answer is not kept
    const placed = poses.filter(Boolean).length,
      keep = { ...lens },
      trust = () => lens.f > 0.3 * lens0.f && lens.f < 3 * lens0.f && Math.abs(lens.k1) < 0.5;
    let obs = settle(placed >= 6, 20);
    if (!trust()) {
      lens = keep;
      obs = settle(false, 10);
    }
    // drop spots seen badly
    const err = (o: { cam: number; pt: number; x: [number, number] }) => {
      const R = Rm[o.cam]!,
        p = poses[o.cam]!,
        X = pts[o.pt],
        z = depth(R, p.t, X);
      if (z <= 0) return Infinity;
      const a = (R[0] * X[0] + R[1] * X[1] + R[2] * X[2] + p.t[0]) / z,
        b = (R[3] * X[0] + R[4] * X[1] + R[5] * X[2] + p.t[1]) / z,
        r2 = a * a + b * b,
        d = 1 + lens.k1 * r2 + lens.k2 * r2 * r2;
      return Math.hypot(lens.f * a * d + lens.cx - o.x[0], lens.f * b * d + lens.cy - o.x[1]);
    };
    const badPts = new Set(obs.filter(o => err(o) > 3).map(o => o.pt));
    tracks.forEach((_, ti) => {
      const p = ptOf.get(ti);
      if (p !== undefined && badPts.has(p)) ptOf.delete(ti);
    });
    // with everything settled, photos that couldn't be placed before may be now
    tried.clear();
    placeMore('Placing the last cameras');
    onProgress?.('Refining', 0.7);
    obs = settle(poses.filter(Boolean).length >= 6 && trust(), 20);
    const e = obs.map(err),
      rms = Math.sqrt(e.reduce((a, x) => a + x * x, 0) / Math.max(1, e.length));
    return { lens, poses, Rm, pts, ptOf, rms, obs };
  };

  // 6. Photos can fall into groups that share few markings with each other (photos from high up, and from low
  // down). Build the biggest group, then one from the photos it couldn't place, and join the two where they share
  // cameras; then carry on from the joined set.
  /** Starts from scratch; where the only good starting pair sees just a flat surface, tries both its motions. */
  const fresh = (avoid: Set<number>) => {
    try {
      return solve(avoid, null);
    } catch (e: any) {
      if (!e?.flat) throw e;
      const p = e.flat as (typeof pairs)[number];
      let pick: ReturnType<typeof solve> | null = null;
      for (const mv of p.moves) {
        let r: ReturnType<typeof solve>;
        try {
          r = solve(avoid, null, { a: p.a, b: p.b, R: mv.R, t: mv.t });
        } catch {
          continue;
        }
        const n = r.poses.filter(Boolean).length,
          m = pick ? pick.poses.filter(Boolean).length : -1;
        if (!pick || n > m || (n === m && r.rms < pick.rms)) pick = r;
      }
      if (!pick)
        throw new Error('No two photos are far enough apart to judge depth from. Walk further round between photos.');
      return pick;
    }
  };
  let best = fresh(new Set());
  for (let round = 0; round < 3; round++) {
    const placedNow = new Set(best.poses.map((p, i) => (p ? i : -1)).filter(i => i >= 0));
    if (N - placedNow.size < 3) break;
    let other: ReturnType<typeof solve>;
    try {
      onProgress?.('Joining groups of photos', round / 3);
      other = fresh(placedNow);
    } catch {
      break;
    }
    const joined = join(best, other);
    if (!joined) break;
    best = solve(new Set(), joined);
  }
  const seen = new Map<number, number>();
  for (const o of best.obs) seen.set(o.pt, (seen.get(o.pt) ?? 0) + 1);
  return {
    lens: best.lens,
    poses: best.poses,
    points: [...new Set(best.ptOf.values())].map(p => ({ X: best.pts[p], seen: seen.get(p) ?? 0 })),
    rms: best.rms,
  };

  /**
   * Two sets of cameras made separately, joined into one: the second moved, turned and scaled onto the first so the
   * cameras both placed line up (at least three, fitted by least squares). null if they share too few.
   */
  function join(A: State, B: State): State | null {
    const both = A.poses.map((p, i) => (p && B.poses[i] ? i : -1)).filter(i => i >= 0);
    (globalThis as any).__sfmLog?.('join', {
      a: A.poses.filter(Boolean).length,
      b: B.poses.filter(Boolean).length,
      both: both.length,
    });
    if (both.length < 3) return null;
    const centreOf = (p: Placed) => {
      const R = rodrigues(p.r);
      return [0, 1, 2].map(k => -(R[k] * p.t[0] + R[3 + k] * p.t[1] + R[6 + k] * p.t[2]));
    };
    const a = both.map(i => centreOf(A.poses[i]!)),
      b = both.map(i => centreOf(B.poses[i]!)),
      ma = [0, 1, 2].map(k => a.reduce((s, v) => s + v[k], 0) / a.length),
      mb = [0, 1, 2].map(k => b.reduce((s, v) => s + v[k], 0) / b.length),
      S = new Array(9).fill(0);
    for (let i = 0; i < a.length; i++)
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) S[r * 3 + c] += (a[i][r] - ma[r]) * (b[i][c] - mb[c]);
    // the turn: the nearest rotation to S (A from B); also the cameras' own turns must agree with it
    const Rs = nearestRotation(S),
      vb = b.reduce((s, v) => s + (v[0] - mb[0]) ** 2 + (v[1] - mb[1]) ** 2 + (v[2] - mb[2]) ** 2, 0);
    let num = 0;
    for (let i = 0; i < a.length; i++) {
      const d = b[i].map((x, k) => x - mb[k]),
        rd = [0, 1, 2].map(r => Rs[r * 3] * d[0] + Rs[r * 3 + 1] * d[1] + Rs[r * 3 + 2] * d[2]);
      num += rd[0] * (a[i][0] - ma[0]) + rd[1] * (a[i][1] - ma[1]) + rd[2] * (a[i][2] - ma[2]);
    }
    const sc = num / vb,
      T = [0, 1, 2].map(r => ma[r] - sc * (Rs[r * 3] * mb[0] + Rs[r * 3 + 1] * mb[1] + Rs[r * 3 + 2] * mb[2]));
    if (!(sc > 0) || det(Rs) < 0) return null;
    // check: each shared camera's turn, carried across, matches its turn in A within a few degrees
    for (const i of both) {
      const Rb = B.Rm[i]!,
        Rn = mul(Rb, tr(Rs)),
        Ra = A.Rm[i]!,
        c = (Ra.reduce((s, x, k) => s + x * Rn[k], 0) - 1) / 2;
      if (c < Math.cos((5 * Math.PI) / 180)) return null;
    }
    const poses = A.poses.slice(),
      Rm = A.Rm.slice();
    B.poses.forEach((p, i) => {
      if (!p || poses[i]) return;
      const Rn = mul(B.Rm[i]!, tr(Rs)),
        t = [0, 1, 2].map(r => sc * p.t[r] - (Rn[r * 3] * T[0] + Rn[r * 3 + 1] * T[1] + Rn[r * 3 + 2] * T[2])) as V3;
      poses[i] = { r: unrodrigues(Rn), t };
      Rm[i] = Rn;
    });
    const pts = A.pts.slice(),
      ptOf = new Map(A.ptOf);
    for (const [ti, k] of B.ptOf) {
      if (ptOf.has(ti)) continue;
      const X = B.pts[k];
      ptOf.set(ti, pts.length);
      pts.push([0, 1, 2].map(r => sc * (Rs[r * 3] * X[0] + Rs[r * 3 + 1] * X[1] + Rs[r * 3 + 2] * X[2]) + T[r]) as V3);
    }
    return { poses, Rm, pts, ptOf, lens: A.lens };
  }
}
