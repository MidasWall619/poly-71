// Open and closed chains of sketch curves, used as the path of a sweep, the centre line of a loft and a guide rail.
// A path is a list of segments (see Seg in sketch2d.ts) joined end to start. Everything here is exact for lines
// and arcs; Bézier and elliptic pieces are split exactly at a parameter, and only their lengths are worked out
// numerically (to well under a micron).
import type { Entity, Node, V2 } from './types';
import { arcFrom3, seg, toCurves, type Seg } from './sketch2d';

/** A sketch kept as lines (a path, guide rail or centre line): drawn, never solid. */
export const isLines = (n: Pick<Node, 'type' | 'params'>) => n.type === 'sketch' && n.params?.op === 'lines';

export interface Path {
  segs: Seg[];
  closed: boolean;
}

const TAU = Math.PI * 2;
const JOIN = 1e-3;
const same = (a: V2, b: V2) => Math.abs(a[0] - b[0]) < JOIN && Math.abs(a[1] - b[1]) < JOIN;
const lerp = (a: V2, b: V2, t: number): V2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/**
 * The drawing's pieces (construction left out) joined end to end into one chain, open or closed.
 * null when they branch, have a gap, or there is nothing drawn.
 */
export function pathOf(ents: Entity[]): Path | null {
  const curves = toCurves(ents.filter(e => !e.con));
  if (!curves.length) return null;
  // how many curve ends meet at each point
  const ends: V2[] = [],
    count: number[] = [];
  const at = (p: V2) => {
    let i = ends.findIndex(q => same(p, q));
    if (i < 0) {
      i = ends.push(p) - 1;
      count.push(0);
    }
    return i;
  };
  for (const c of curves) {
    count[at(c.a)]++;
    count[at(c.b)]++;
  }
  if (count.some(n => n > 2)) return null; // it branches
  const loose = ends.filter((_, i) => count[i] === 1);
  if (loose.length !== 0 && loose.length !== 2) return null;
  const closed = loose.length === 0;
  const left = [...curves],
    out: Seg[] = [];
  let here = closed ? left[0].a : loose[0];
  while (left.length) {
    const i = left.findIndex(c => same(c.a, here) || same(c.b, here));
    if (i < 0) return null; // a gap: two separate pieces
    const c = left.splice(i, 1)[0],
      rev = !same(c.a, here);
    out.push(...seg(c, rev));
    here = rev ? c.a : c.b;
  }
  return { segs: out, closed };
}

const arcOf = (s: Extract<Seg, { t: 'arc' }>) => {
  const q = arcFrom3(s.a, s.m, s.b);
  if (!q) return null;
  // the angle at a, and the signed sweep from a to b through m
  const a0 = Math.atan2(s.a[1] - q.c[1], s.a[0] - q.c[0]),
    span = q.e - q.s;
  return { c: q.c, r: q.r, a0, sweep: q.ccw ? span : -span };
};
const ellipseAt = (s: Extract<Seg, { t: 'ellipse' }>, t: number): V2 => {
  const x = s.rx * Math.cos(t),
    y = s.ry * Math.sin(t),
    c = Math.cos(s.rot),
    n = Math.sin(s.rot);
  return [s.c[0] + x * c - y * n, s.c[1] + x * n + y * c];
};
const bez = (p: [V2, V2, V2, V2], t: number): V2 => {
  const u = 1 - t;
  return [
    u * u * u * p[0][0] + 3 * u * u * t * p[1][0] + 3 * u * t * t * p[2][0] + t * t * t * p[3][0],
    u * u * u * p[0][1] + 3 * u * u * t * p[1][1] + 3 * u * t * t * p[2][1] + t * t * t * p[3][1],
  ];
};

/** The point a fraction u (0 to 1) of the way along a segment, by its own parameter (not by length). */
export function segAt(s: Seg, u: number): V2 {
  if (s.t === 'line') return lerp(s.a, s.b, u);
  if (s.t === 'arc') {
    const q = arcOf(s);
    if (!q) return lerp(s.a, s.b, u);
    const t = q.a0 + q.sweep * u;
    return [q.c[0] + q.r * Math.cos(t), q.c[1] + q.r * Math.sin(t)];
  }
  if (s.t === 'bezier') return bez(s.p, u);
  return ellipseAt(s, s.rev ? s.e + (s.s - s.e) * u : s.s + (s.e - s.s) * u);
}
export const startOf = (s: Seg): V2 => segAt(s, 0);
export const endOf = (s: Seg): V2 => segAt(s, 1);

// 32-point Gauss–Legendre, applied over 16 equal pieces: lengths good to far below a micron for sketch-sized curves
const GX: number[] = [],
  GW: number[] = [];
{
  const n = 16;
  for (let i = 1; i <= n; i++) {
    let x = Math.cos((Math.PI * (i - 0.25)) / (n + 0.5)),
      dp = 0;
    for (let k = 0; k < 100; k++) {
      let p0 = 1,
        p1 = x;
      for (let j = 2; j <= n; j++) [p0, p1] = [p1, ((2 * j - 1) * x * p1 - (j - 1) * p0) / j];
      dp = (n * (x * p1 - p0)) / (x * x - 1);
      const dx = p1 / dp;
      x -= dx;
      if (Math.abs(dx) < 1e-15) break;
    }
    GX.push(x);
    GW.push(2 / ((1 - x * x) * dp * dp));
  }
}
const speed = (s: Seg, u: number) => {
  const h = 1e-6,
    a = segAt(s, Math.max(0, u - h)),
    b = segAt(s, Math.min(1, u + h));
  return Math.hypot(b[0] - a[0], b[1] - a[1]) / (Math.min(1, u + h) - Math.max(0, u - h));
};
/** Length of a segment from parameter 0 to u. */
export function segLength(s: Seg, u = 1): number {
  if (s.t === 'line') return Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]) * u;
  if (s.t === 'arc') {
    const q = arcOf(s);
    return q ? q.r * Math.abs(q.sweep) * u : Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]) * u;
  }
  const pieces = 16;
  let L = 0;
  for (let k = 0; k < pieces; k++) {
    const lo = (u * k) / pieces,
      hi = (u * (k + 1)) / pieces;
    for (let i = 0; i < GX.length; i++) {
      const m = (lo + hi) / 2,
        r = (hi - lo) / 2;
      L += GW[i] * r * (speed(s, m + r * GX[i]) + speed(s, m - r * GX[i]));
    }
  }
  return L / 2;
}
export const pathLength = (p: Path) => p.segs.reduce((a, s) => a + segLength(s), 0);

/** Splits a segment at parameter u into the part before and the part after, each the same kind of curve. */
export function splitSeg(s: Seg, u: number): [Seg, Seg] {
  const p = segAt(s, u);
  if (s.t === 'line')
    return [
      { ...s, b: p },
      { ...s, a: p },
    ];
  if (s.t === 'arc') {
    return [
      { t: 'arc', a: s.a, m: segAt(s, u / 2), b: p },
      { t: 'arc', a: p, m: segAt(s, (1 + u) / 2), b: s.b },
    ];
  }
  if (s.t === 'bezier') {
    const [a, b, c, d] = s.p,
      ab = lerp(a, b, u),
      bc = lerp(b, c, u),
      cd = lerp(c, d, u),
      abc = lerp(ab, bc, u),
      bcd = lerp(bc, cd, u),
      m = lerp(abc, bcd, u);
    return [
      { t: 'bezier', p: [a, ab, abc, m] },
      { t: 'bezier', p: [m, bcd, cd, d] },
    ];
  }
  const t = s.rev ? s.e + (s.s - s.e) * u : s.s + (s.e - s.s) * u;
  return s.rev
    ? [
        { ...s, s: t },
        { ...s, e: t },
      ]
    : [
        { ...s, e: t },
        { ...s, s: t },
      ];
}
/** The parameter on a segment where its length from the start reaches L. */
function paramAtLength(s: Seg, L: number): number {
  const total = segLength(s);
  if (s.t === 'line' || s.t === 'arc') return Math.min(1, Math.max(0, L / total));
  let lo = 0,
    hi = 1;
  for (let k = 0; k < 60 && hi - lo > 1e-13; k++) {
    const m = (lo + hi) / 2;
    if (segLength(s, m) < L) lo = m;
    else hi = m;
  }
  return (lo + hi) / 2;
}
/** The first fraction f (0 to 1) of a path, measured along its length. */
export function trimPath(p: Path, f: number): Path {
  if (f >= 1 - 1e-12) return p;
  const want = pathLength(p) * Math.max(0, f),
    out: Seg[] = [];
  let got = 0;
  for (const s of p.segs) {
    const L = segLength(s);
    if (got + L <= want + 1e-12) {
      out.push(s);
      got += L;
      continue;
    }
    const u = paramAtLength(s, want - got);
    if (u > 1e-12) out.push(splitSeg(s, u)[0]);
    break;
  }
  return { segs: out, closed: false };
}
const reverseSeg = (s: Seg): Seg =>
  s.t === 'line'
    ? { t: 'line', a: s.b, b: s.a }
    : s.t === 'arc'
      ? { t: 'arc', a: s.b, m: s.m, b: s.a }
      : s.t === 'bezier'
        ? { t: 'bezier', p: [s.p[3], s.p[2], s.p[1], s.p[0]] }
        : { ...s, rev: !s.rev };
/** The same path, followed the other way. */
export const reversePath = (p: Path): Path => ({ segs: p.segs.map(reverseSeg).reverse(), closed: p.closed });

/**
 * A closed path made to start at the point on it nearest p (splitting a segment there if need be);
 * an open path turned round, if need be, so it starts at the end nearer p.
 */
export function startNear(path: Path, p: V2): Path {
  const d = (q: V2) => Math.hypot(q[0] - p[0], q[1] - p[1]);
  if (!path.closed)
    return d(endOf(path.segs[path.segs.length - 1])) < d(startOf(path.segs[0])) - 1e-9 ? reversePath(path) : path;
  let best = { i: 0, u: 0, d: Infinity };
  path.segs.forEach((s, i) => {
    // coarse search, then golden-section refine
    let bu = 0,
      bd = Infinity;
    for (let k = 0; k <= 64; k++) {
      const q = d(segAt(s, k / 64));
      if (q < bd) [bd, bu] = [q, k / 64];
    }
    let lo = Math.max(0, bu - 1 / 64),
      hi = Math.min(1, bu + 1 / 64);
    for (let k = 0; k < 80; k++) {
      const a = lo + (hi - lo) * 0.382,
        b = lo + (hi - lo) * 0.618;
      if (d(segAt(s, a)) < d(segAt(s, b))) hi = b;
      else lo = a;
    }
    const u = (lo + hi) / 2,
      q = d(segAt(s, u));
    if (q < best.d) best = { i, u, d: q };
  });
  const segs = path.segs.slice();
  let { i, u } = best;
  if (u > 1 - 1e-9) [i, u] = [(i + 1) % segs.length, 0];
  if (u > 1e-9) {
    const [a, b] = splitSeg(segs[i], u);
    return { segs: [b, ...segs.slice(i + 1), ...segs.slice(0, i), a], closed: true };
  }
  return { segs: [...segs.slice(i), ...segs.slice(0, i)], closed: true };
}

/**
 * Points along a path about `step` apart (closer on tight bends), each with its distance along the path.
 * The last point is the end of the path.
 */
export function samplePath(p: Path, step = 0.25): { pts: V2[]; at: number[] } {
  const pts: V2[] = [],
    at: number[] = [];
  let got = 0;
  p.segs.forEach((s, k) => {
    const L = segLength(s),
      n = Math.max(s.t === 'line' ? 1 : 8, Math.ceil(L / step));
    for (let i = 0; i < n; i++) {
      pts.push(segAt(s, s.t === 'line' || s.t === 'arc' ? i / n : paramAtLength(s, (L * i) / n)));
      at.push(got + (L * i) / n);
    }
    got += L;
    if (k === p.segs.length - 1) {
      pts.push(endOf(s));
      at.push(got);
    }
  });
  return { pts, at };
}

/** True if no two segments of the chain meet at a sharp corner (within about a degree). */
export function smoothPath(p: Path): boolean {
  const dir = (s: Seg, u: number): V2 => {
    const a = segAt(s, Math.max(0, u - 1e-5)),
      b = segAt(s, Math.min(1, u + 1e-5)),
      l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  };
  const n = p.segs.length;
  for (let i = 0; i < (p.closed ? n : n - 1); i++) {
    const a = dir(p.segs[i], 1),
      b = dir(p.segs[(i + 1) % n], 0);
    if (a[0] * b[0] + a[1] * b[1] < Math.cos((TAU / 360) * 1)) return false;
  }
  return true;
}
