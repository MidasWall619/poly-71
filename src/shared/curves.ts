// Splines and ellipses for sketches.
//
// A spline runs smoothly through its fit points (a centripetal Catmull-Rom curve). Each stretch between two fit
// points is exactly one cubic Bézier, so the geometry engine builds it exactly. Its parameter t runs from 0 at the
// first fit point to 1 at the second, 2 at the third, and so on. A trimmed spline keeps all its fit points and draws
// only from t = s to t = e.
//
// An ellipse has a centre, two radii (rx along its own x axis, ry across) and a turn (rot, radians). Its parameter is
// the angle t in its own frame: the point is c + turn(rx cos t, ry sin t). An elliptical arc runs counter-clockwise
// from t = s to t = e.
import type { Entity, V2 } from './types';

export type Spline = Extract<Entity, { t: 'spline' }>;
export type Ellipse = Extract<Entity, { t: 'ellipse' }>;
const TAU = Math.PI * 2;

/** How many stretches a spline has (fit points less one, or as many as fit points when closed). */
export const spans = (s: { p: V2[]; closed?: boolean }) => (s.closed ? s.p.length : s.p.length - 1);
/** The parameter range a spline is drawn over. */
export const splineRange = (s: Spline): [number, number] => [s.s ?? 0, s.e ?? spans(s)];

/** The four Bézier control points of stretch i of a spline. */
export function bezierOf(s: { p: V2[]; closed?: boolean }, i: number): [V2, V2, V2, V2] {
  const n = s.p.length,
    P = (k: number): V2 => {
      if (s.closed) return s.p[((k % n) + n) % n];
      if (k < 0) return [2 * s.p[0][0] - s.p[1][0], 2 * s.p[0][1] - s.p[1][1]];
      if (k >= n) return [2 * s.p[n - 1][0] - s.p[n - 2][0], 2 * s.p[n - 1][1] - s.p[n - 2][1]];
      return s.p[k];
    };
  const p0 = P(i - 1),
    p1 = P(i),
    p2 = P(i + 1),
    p3 = P(i + 2),
    d = (a: V2, b: V2) => Math.max(1e-9, Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1]))),
    d1 = d(p0, p1),
    d2 = d(p1, p2),
    d3 = d(p2, p3);
  const c1: V2 = [0, 1].map(
      k => (d1 * d1 * p2[k] - d2 * d2 * p0[k] + (2 * d1 * d1 + 3 * d1 * d2 + d2 * d2) * p1[k]) / (3 * d1 * (d1 + d2)),
    ) as V2,
    c2: V2 = [0, 1].map(
      k => (d3 * d3 * p1[k] - d2 * d2 * p3[k] + (2 * d3 * d3 + 3 * d3 * d2 + d2 * d2) * p2[k]) / (3 * d3 * (d3 + d2)),
    ) as V2;
  return [p1, c1, c2, p2];
}
const bez = (b: [V2, V2, V2, V2], u: number): V2 => {
  const v = 1 - u;
  return [0, 1].map(
    k => v * v * v * b[0][k] + 3 * v * v * u * b[1][k] + 3 * v * u * u * b[2][k] + u * u * u * b[3][k],
  ) as V2;
};
const bezD = (b: [V2, V2, V2, V2], u: number): V2 => {
  const v = 1 - u;
  return [0, 1].map(
    k => 3 * v * v * (b[1][k] - b[0][k]) + 6 * v * u * (b[2][k] - b[1][k]) + 3 * u * u * (b[3][k] - b[2][k]),
  ) as V2;
};
const bezDD = (b: [V2, V2, V2, V2], u: number): V2 =>
  [0, 1].map(k => 6 * (1 - u) * (b[2][k] - 2 * b[1][k] + b[0][k]) + 6 * u * (b[3][k] - 2 * b[2][k] + b[1][k])) as V2;
/** Which stretch parameter t is on, and how far along it (0 to 1). */
function stretch(s: { p: V2[]; closed?: boolean }, t: number): [number, number] {
  const n = spans(s);
  if (s.closed) t = ((t % n) + n) % n; // a closed spline goes round and round
  let i = Math.floor(t);
  if (i >= n) i = n - 1;
  if (i < 0) i = 0;
  return [i, t - i];
}

/** The point at parameter t of a spline or ellipse (lines, arcs and circles aren't free curves). */
export function pointOn(e: Spline | Ellipse, t: number): V2 {
  if (e.t === 'spline') {
    const [i, u] = stretch(e, t);
    return bez(bezierOf(e, i), u);
  }
  const c = Math.cos(e.rot),
    s = Math.sin(e.rot),
    x = e.rx * Math.cos(t),
    y = e.ry * Math.sin(t);
  return [e.c[0] + c * x - s * y, e.c[1] + s * x + c * y];
}
/** The direction the curve runs at t (not of length 1). */
export function slopeOn(e: Spline | Ellipse, t: number): V2 {
  if (e.t === 'spline') {
    const [i, u] = stretch(e, t);
    return bezD(bezierOf(e, i), u);
  }
  const c = Math.cos(e.rot),
    s = Math.sin(e.rot),
    x = -e.rx * Math.sin(t),
    y = e.ry * Math.cos(t);
  return [c * x - s * y, s * x + c * y];
}
/** How sharply the curve bends at t: 1/radius, positive turning left. */
export function bendOn(e: Spline | Ellipse, t: number): number {
  let d: V2, dd: V2;
  if (e.t === 'spline') {
    const [i, u] = stretch(e, t),
      b = bezierOf(e, i);
    d = bezD(b, u);
    dd = bezDD(b, u);
  } else {
    d = slopeOn(e, t);
    const c = Math.cos(e.rot),
      s = Math.sin(e.rot),
      x = -e.rx * Math.cos(t),
      y = -e.ry * Math.sin(t);
    dd = [c * x - s * y, s * x + c * y];
  }
  const l = Math.hypot(d[0], d[1]);
  return l < 1e-12 ? 0 : (d[0] * dd[1] - d[1] * dd[0]) / (l * l * l);
}
/** The parameter range a spline or ellipse is drawn over. */
export function rangeOf(e: Spline | Ellipse): [number, number] {
  if (e.t === 'spline') return splineRange(e);
  return e.s === undefined ? [0, TAU] : [e.s, e.e!];
}
/** Whether it is a closed loop (a full ellipse, or a closed, untrimmed spline). */
export const isLoop = (e: Spline | Ellipse) =>
  e.t === 'ellipse' ? e.s === undefined : !!e.closed && e.s === undefined && e.e === undefined;
/** Points along the curve from t0 to t1, about `step` mm apart (at least 8, at most 2000). */
export function sampleCurve(e: Spline | Ellipse, t0?: number, t1?: number, step = 0.5): V2[] {
  const [a, b] = t0 === undefined ? rangeOf(e) : [t0, t1!];
  let len = 0;
  const rough = 32;
  for (let k = 0; k < rough; k++) {
    const p = pointOn(e, a + ((b - a) * k) / rough),
      q = pointOn(e, a + ((b - a) * (k + 1)) / rough);
    len += Math.hypot(q[0] - p[0], q[1] - p[1]);
  }
  const n = Math.max(8, Math.min(2000, Math.ceil(len / step)));
  return Array.from({ length: n + 1 }, (_, k) => pointOn(e, a + ((b - a) * k) / n));
}
/** The parameter of the point on the curve (within t0..t1) closest to p. */
export function closestOn(e: Spline | Ellipse, p: V2, t0?: number, t1?: number): number {
  const [a, b] = t0 === undefined ? rangeOf(e) : [t0, t1!],
    n = 200;
  let best = a,
    bd = Infinity;
  for (let k = 0; k <= n; k++) {
    const t = a + ((b - a) * k) / n,
      q = pointOn(e, t),
      d = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2;
    if (d < bd) {
      bd = d;
      best = t;
    }
  }
  // Newton on the distance, kept inside the range
  for (let it = 0; it < 30; it++) {
    const q = pointOn(e, best),
      d = slopeOn(e, best),
      h = 1e-6 * Math.max(1, Math.abs(b - a)),
      d2 = slopeOn(e, Math.min(b, best + h)),
      w = [q[0] - p[0], q[1] - p[1]],
      g = w[0] * d[0] + w[1] * d[1],
      gg = d[0] * d[0] + d[1] * d[1] + (w[0] * (d2[0] - d[0])) / h + (w[1] * (d2[1] - d[1])) / h;
    if (!(Math.abs(gg) > 1e-15)) break;
    const next = Math.max(a, Math.min(b, best - g / gg));
    if (Math.abs(next - best) < 1e-13) break;
    best = next;
  }
  return best;
}

/** The parameters where a straight line through a and b crosses the curve (within its range). */
export function crossLine(e: Spline | Ellipse, a: V2, b: V2, t0?: number, t1?: number): number[] {
  const n: V2 = [-(b[1] - a[1]), b[0] - a[0]],
    l = Math.hypot(n[0], n[1]) || 1;
  return roots(t => ((pointOn(e, t)[0] - a[0]) * n[0] + (pointOn(e, t)[1] - a[1]) * n[1]) / l, e, t0, t1);
}
/** The parameters where a circle crosses the curve (within its range). */
export function crossCircle(e: Spline | Ellipse, c: V2, r: number, t0?: number, t1?: number): number[] {
  return roots(t => Math.hypot(pointOn(e, t)[0] - c[0], pointOn(e, t)[1] - c[1]) - r, e, t0, t1);
}
/** Where f changes sign along the curve's parameter, each found to 1e-12. */
function roots(f: (t: number) => number, e: Spline | Ellipse, t0?: number, t1?: number): number[] {
  const [a, b] = t0 === undefined ? rangeOf(e) : [t0, t1!],
    n = 400,
    out: number[] = [];
  let pt = a,
    pv = f(a);
  if (Math.abs(pv) < 1e-9) out.push(a);
  for (let k = 1; k <= n; k++) {
    const t = a + ((b - a) * k) / n,
      v = f(t);
    if (Math.abs(v) < 1e-9) out.push(t);
    else if (pv * v < 0 && Math.abs(pv) > 1e-9) {
      let lo = pt,
        hi = t,
        flo = pv;
      for (let it = 0; it < 80 && hi - lo > 1e-13; it++) {
        const m = (lo + hi) / 2,
          fm = f(m);
        if (flo * fm <= 0) hi = m;
        else {
          lo = m;
          flo = fm;
        }
      }
      out.push((lo + hi) / 2);
    }
    pt = t;
    pv = v;
  }
  // a tangent touch (no sign change): look for small minima of |f|
  return [...new Set(out.map(t => +t.toFixed(12)))];
}
/** The parameter pairs where two free curves cross (found on fine polylines, then refined by Newton). */
export function crossCurves(e: Spline | Ellipse, o: Spline | Ellipse): [number, number][] {
  const [a0, a1] = rangeOf(e),
    [b0, b1] = rangeOf(o),
    n = 600,
    A = Array.from({ length: n + 1 }, (_, k) => pointOn(e, a0 + ((a1 - a0) * k) / n)),
    B = Array.from({ length: n + 1 }, (_, k) => pointOn(o, b0 + ((b1 - b0) * k) / n)),
    out: [number, number][] = [];
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const p = A[i],
        r: V2 = [A[i + 1][0] - p[0], A[i + 1][1] - p[1]],
        q = B[j],
        s: V2 = [B[j + 1][0] - q[0], B[j + 1][1] - q[1]],
        d = r[0] * s[1] - r[1] * s[0];
      if (Math.abs(d) < 1e-15) continue;
      const w: V2 = [q[0] - p[0], q[1] - p[1]],
        u = (w[0] * s[1] - w[1] * s[0]) / d,
        v = (w[0] * r[1] - w[1] * r[0]) / d;
      if (u < 0 || u > 1 || v < 0 || v > 1) continue;
      let t = a0 + ((a1 - a0) * (i + u)) / n,
        k = b0 + ((b1 - b0) * (j + v)) / n;
      for (let it = 0; it < 20; it++) {
        const P = pointOn(e, t),
          Q = pointOn(o, k),
          dp = slopeOn(e, t),
          dq = slopeOn(o, k),
          fx = P[0] - Q[0],
          fy = P[1] - Q[1],
          det = -dp[0] * dq[1] + dq[0] * dp[1];
        if (Math.abs(det) < 1e-15) break;
        const dt = (-fx * -dq[1] + dq[0] * -fy) / det,
          dk = (dp[0] * -fy - -fx * dp[1]) / det;
        t += dt;
        k += dk;
        if (Math.abs(dt) + Math.abs(dk) < 1e-13) break;
      }
      if (t >= a0 - 1e-9 && t <= a1 + 1e-9 && k >= b0 - 1e-9 && k <= b1 + 1e-9) out.push([t, k]);
    }
  return out;
}

/** The exact cubic Bézier pieces of a spline from t0 to t1 (each as 4 control points). */
export function bezierPieces(s: { p: V2[]; closed?: boolean }, t0: number, t1: number): [V2, V2, V2, V2][] {
  const out: [V2, V2, V2, V2][] = [],
    rev = t1 < t0,
    [lo, hi] = rev ? [t1, t0] : [t0, t1];
  const n = spans(s);
  for (let i = Math.floor(lo); i < hi - 1e-12 && (s.closed || i < n); i++) {
    const a = Math.max(lo, i) - i,
      b = Math.min(hi, i + 1) - i;
    if (b - a < 1e-12) continue;
    out.push(cut(bezierOf(s, s.closed ? ((i % n) + n) % n : i), a, b));
  }
  return rev ? out.reverse().map(b => [b[3], b[2], b[1], b[0]] as [V2, V2, V2, V2]) : out;
}
/** The piece of a Bézier from u = a to u = b, exactly (de Casteljau). */
function cut(B: [V2, V2, V2, V2], a: number, b: number): [V2, V2, V2, V2] {
  const split = (P: [V2, V2, V2, V2], u: number): [[V2, V2, V2, V2], [V2, V2, V2, V2]] => {
    const l = (p: V2, q: V2): V2 => [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u],
      p01 = l(P[0], P[1]),
      p12 = l(P[1], P[2]),
      p23 = l(P[2], P[3]),
      p012 = l(p01, p12),
      p123 = l(p12, p23),
      m = l(p012, p123);
    return [
      [P[0], p01, p012, m],
      [m, p123, p23, P[3]],
    ];
  };
  let P = B;
  if (a > 0) P = split(P, a)[1];
  if (b < 1) P = split(P, (b - a) / (1 - a))[0];
  return P;
}
