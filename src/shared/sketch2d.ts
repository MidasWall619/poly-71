// Turns loose sketch lines, arcs and circles into closed regions.
// 1. split every curve where it crosses another, 2. walk the resulting planar graph to find
// the smallest closed areas, 3. work out which sit inside which, 4. trace the outline of the
// areas that are switched on. Overlapping shapes therefore "just work" with no trimming.
import type { Entity, V2 } from './types';
import {
  bendOn,
  bezierPieces,
  closestOn,
  crossCircle,
  crossCurves,
  crossLine,
  isLoop,
  pointOn,
  rangeOf,
  sampleCurve,
  slopeOn,
  type Ellipse,
  type Spline,
} from './curves';

const EPS = 1e-4;
/**
 * A sketch curve: a line from a to b, an arc about c with radius r from angle s to e (radians, counter-clockwise),
 * or a piece of a spline or ellipse (`src`) from its parameter s to e.
 */
export type Curve =
  | { k: 'l'; a: V2; b: V2 }
  | { k: 'a'; c: V2; r: number; s: number; e: number; a: V2; b: V2 } // CCW from angle s to e (e > s)
  | { k: 'f'; src: Spline | Ellipse; s: number; e: number; a: V2; b: V2 };

/** A closed chain of curves, each used forwards or reversed, with its signed area. */
export interface Loop {
  segs: { c: Curve; rev: boolean }[];
  area: number;
  poly: V2[];
}
/** A closed area of the sketch: its outer loop and any holes. */
export interface Region {
  loop: Loop;
  holes: Loop[];
  on: boolean;
  seed: V2;
  depth: number;
}
/** A region in the form the kernel takes: the outer boundary and the holes, as lines and three-point arcs. */
export interface Outline {
  outer: Seg[];
  holes: Seg[][];
}
/**
 * A line, an arc through three points, a cubic Bézier (four control points, from the first to the last), or an
 * elliptical arc (counter-clockwise from parameter s to e; rev means it is followed from e to s).
 */
export type Seg =
  | { t: 'line'; a: V2; b: V2 }
  | { t: 'arc'; a: V2; m: V2; b: V2 }
  | { t: 'bezier'; p: [V2, V2, V2, V2] }
  | { t: 'ellipse'; c: V2; rx: number; ry: number; rot: number; s: number; e: number; rev: boolean };

const TAU = Math.PI * 2;
const near = (a: V2, b: V2, e = EPS) => Math.abs(a[0] - b[0]) < e && Math.abs(a[1] - b[1]) < e;
const at = (c: V2, r: number, t: number): V2 => [c[0] + r * Math.cos(t), c[1] + r * Math.sin(t)];
const norm = (t: number) => ((t % TAU) + TAU) % TAU;

/** The circle through three points, as centre, radius and start and end angles. null if they're in a line. */
export function arcFrom3(a: V2, m: V2, b: V2): { c: V2; r: number; s: number; e: number; ccw: boolean } | null {
  const d = 2 * (a[0] * (m[1] - b[1]) + m[0] * (b[1] - a[1]) + b[0] * (a[1] - m[1]));
  if (Math.abs(d) < 1e-9) return null;
  const A = a[0] ** 2 + a[1] ** 2,
    M = m[0] ** 2 + m[1] ** 2,
    B = b[0] ** 2 + b[1] ** 2;
  const c: V2 = [
    (A * (m[1] - b[1]) + M * (b[1] - a[1]) + B * (a[1] - m[1])) / d,
    (A * (b[0] - m[0]) + M * (a[0] - b[0]) + B * (m[0] - a[0])) / d,
  ];
  const r = Math.hypot(a[0] - c[0], a[1] - c[1]);
  const ta = norm(Math.atan2(a[1] - c[1], a[0] - c[0])),
    tb = norm(Math.atan2(b[1] - c[1], b[0] - c[0])),
    tm = norm(Math.atan2(m[1] - c[1], m[0] - c[0]));
  const ccw = norm(tm - ta) < norm(tb - ta);
  return ccw ? { c, r, s: ta, e: ta + norm(tb - ta), ccw } : { c, r, s: tb, e: tb + norm(ta - tb), ccw };
}

export function toCurves(ents: Entity[]): Curve[] {
  const out: Curve[] = [];
  for (const e of ents) {
    if (e.t === 'line') {
      if (!near(e.a, e.b)) out.push({ k: 'l', a: e.a, b: e.b });
    } else if (e.t === 'circle') {
      if (e.r > EPS)
        for (const [s, t] of [
          [0, Math.PI],
          [Math.PI, TAU],
        ])
          out.push({ k: 'a', c: e.c, r: e.r, s, e: t, a: at(e.c, e.r, s), b: at(e.c, e.r, t) });
    } else if (e.t === 'arc') {
      const q = arcFrom3(e.a, e.m, e.b);
      if (!q) out.push({ k: 'l', a: e.a, b: e.b });
      else out.push({ k: 'a', c: q.c, r: q.r, s: q.s, e: q.e, a: at(q.c, q.r, q.s), b: at(q.c, q.r, q.e) });
    } else {
      if (e.t === 'spline' && e.p.length < 2) continue;
      if (e.t === 'ellipse' && !(e.rx > EPS && e.ry > EPS)) continue;
      const [lo, hi] = rangeOf(e),
        piece = (s: number, t: number): Curve => ({ k: 'f', src: e, s, e: t, a: pointOn(e, s), b: pointOn(e, t) });
      // a closed loop goes in as two halves, so it has two ends to join like any other area
      if (isLoop(e)) out.push(piece(lo, (lo + hi) / 2), piece((lo + hi) / 2, hi));
      else if (hi - lo > 1e-9) out.push(piece(lo, hi));
    }
  }
  return out;
}

/** The free curve's parameters where another curve crosses it (within both their drawn ranges). */
function freeHits(f: Extract<Curve, { k: 'f' }>, o: Curve): V2[] {
  if (o.k === 'l') return crossLine(f.src, o.a, o.b, f.s, f.e).map(t => pointOn(f.src, t));
  if (o.k === 'a') return crossCircle(f.src, o.c, o.r, f.s, f.e).map(t => pointOn(f.src, t));
  const pieceOf = (c: Extract<Curve, { k: 'f' }>) => ({ ...c.src, s: c.s, e: c.e, closed: false }) as Spline | Ellipse;
  return crossCurves(pieceOf(f), pieceOf(o)).map(([t]) => pointOn(f.src, t));
}

function hits(p: Curve, q: Curve): V2[] {
  if (p.k === 'f') return freeHits(p, q);
  if (q.k === 'f') return freeHits(q, p);
  if (p.k === 'l' && q.k === 'l') {
    const r: V2 = [p.b[0] - p.a[0], p.b[1] - p.a[1]],
      s: V2 = [q.b[0] - q.a[0], q.b[1] - q.a[1]];
    const d = r[0] * s[1] - r[1] * s[0],
      w: V2 = [q.a[0] - p.a[0], q.a[1] - p.a[1]];
    if (Math.abs(d) < 1e-9 * Math.hypot(...r) * Math.hypot(...s)) {
      // parallel: overlapping ends still split each other
      if (Math.abs(w[0] * r[1] - w[1] * r[0]) / Math.hypot(...r) > EPS) return [];
      return [p.a, p.b, q.a, q.b];
    }
    const t = (w[0] * s[1] - w[1] * s[0]) / d;
    return [[p.a[0] + r[0] * t, p.a[1] + r[1] * t]];
  }
  if (p.k === 'a' && q.k === 'a') {
    const dx = q.c[0] - p.c[0],
      dy = q.c[1] - p.c[1],
      d = Math.hypot(dx, dy);
    if (d < EPS) return Math.abs(p.r - q.r) < EPS ? [p.a, p.b, q.a, q.b] : [];
    if (d > p.r + q.r + EPS || d < Math.abs(p.r - q.r) - EPS) return [];
    const a = (p.r ** 2 - q.r ** 2 + d * d) / (2 * d),
      h = Math.sqrt(Math.max(0, p.r ** 2 - a * a));
    const x = p.c[0] + (dx * a) / d,
      y = p.c[1] + (dy * a) / d;
    return h < EPS
      ? [[x, y]]
      : [
          [x - (dy * h) / d, y + (dx * h) / d],
          [x + (dy * h) / d, y - (dx * h) / d],
        ];
  }
  const l = (p.k === 'l' ? p : q) as Extract<Curve, { k: 'l' }>,
    c = (p.k === 'a' ? p : q) as Extract<Curve, { k: 'a' }>;
  const L = Math.hypot(l.b[0] - l.a[0], l.b[1] - l.a[1]),
    u: V2 = [(l.b[0] - l.a[0]) / L, (l.b[1] - l.a[1]) / L];
  const t = (c.c[0] - l.a[0]) * u[0] + (c.c[1] - l.a[1]) * u[1];
  const f: V2 = [l.a[0] + u[0] * t, l.a[1] + u[1] * t],
    dist = Math.hypot(f[0] - c.c[0], f[1] - c.c[1]);
  if (dist > c.r + EPS) return [];
  const h = Math.sqrt(Math.max(0, c.r ** 2 - dist ** 2));
  return h < 1e-3
    ? [f]
    : [
        [f[0] + u[0] * h, f[1] + u[1] * h],
        [f[0] - u[0] * h, f[1] - u[1] * h],
      ];
}

/** Parameter of a point on a curve (0..1), or null when it's off the end. */
function param(c: Curve, p: V2): number | null {
  if (c.k === 'f') {
    const t = closestOn(c.src, p, c.s, c.e),
      q = pointOn(c.src, t);
    return Math.hypot(q[0] - p[0], q[1] - p[1]) > EPS * 2 ? null : (t - c.s) / (c.e - c.s);
  }
  if (c.k === 'l') {
    const dx = c.b[0] - c.a[0],
      dy = c.b[1] - c.a[1],
      L2 = dx * dx + dy * dy,
      t = ((p[0] - c.a[0]) * dx + (p[1] - c.a[1]) * dy) / L2;
    const e = EPS / Math.sqrt(L2);
    return t < -e || t > 1 + e ? null : t;
  }
  let t = norm(Math.atan2(p[1] - c.c[1], p[0] - c.c[0]) - c.s);
  const span = c.e - c.s,
    e = EPS / c.r;
  if (t > TAU - e) t = 0;
  return t > span + e ? null : t / span;
}
const point = (c: Curve, t: number): V2 =>
  c.k === 'l'
    ? [c.a[0] + (c.b[0] - c.a[0]) * t, c.a[1] + (c.b[1] - c.a[1]) * t]
    : c.k === 'a'
      ? at(c.c, c.r, c.s + (c.e - c.s) * t)
      : pointOn(c.src, c.s + (c.e - c.s) * t);
/** How long a curve is (mm), near enough for deciding what is too short to keep. */
const lengthOf = (c: Curve) => {
  if (c.k === 'l') return Math.hypot(c.b[0] - c.a[0], c.b[1] - c.a[1]);
  if (c.k === 'a') return c.r * (c.e - c.s);
  const P = sampleCurve(c.src, c.s, c.e, 2);
  let l = 0;
  for (let i = 1; i < P.length; i++) l += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
  return l;
};

function split(curves: Curve[]): Curve[] {
  const out: Curve[] = [];
  curves.forEach((c, i) => {
    const ts = [0, 1];
    curves.forEach((o, j) => {
      if (i !== j)
        for (const h of hits(c, o)) {
          const t = param(c, h),
            u = param(o, h);
          if (t !== null && u !== null) ts.push(t);
        }
    });
    ts.sort((a, b) => a - b);
    const len = lengthOf(c);
    let last = 0;
    for (const t of ts) {
      if ((t - last) * len < EPS * 2) continue;
      const end = (1 - t) * len < EPS * 2 ? 1 : t;
      if (c.k === 'l') out.push({ k: 'l', a: point(c, last), b: point(c, end) });
      else if (c.k === 'f') {
        const s = c.s + (c.e - c.s) * last,
          e = c.s + (c.e - c.s) * end;
        out.push({ ...c, s, e, a: pointOn(c.src, s), b: pointOn(c.src, e) });
      } else {
        const s = c.s + (c.e - c.s) * last,
          e = c.s + (c.e - c.s) * end;
        out.push({ ...c, s, e, a: at(c.c, c.r, s), b: at(c.c, c.r, e) });
      }
      last = end;
      if (end === 1) break;
    }
  });
  // drop exact duplicates (two lines drawn on top of each other)
  return out.filter(
    (c, i) =>
      !out.some(
        (o, j) =>
          j < i &&
          o.k === c.k &&
          ((near(o.a, c.a) && near(o.b, c.b)) || (near(o.a, c.b) && near(o.b, c.a))) &&
          near(point(o, 0.5), point(c, 0.5)),
      ),
  );
}

interface Half {
  c: Curve;
  rev: boolean;
  from: number;
  to: number;
  ang: number;
  bend: number;
  twin: Half;
  loop?: number;
  used?: boolean;
}
const pts = (c: Curve, rev: boolean): V2[] => {
  if (c.k === 'f') {
    const P = sampleCurve(c.src, c.s, c.e, 0.5);
    P.pop(); // the end is the next curve's start
    return rev ? [pointOn(c.src, c.e), ...P.slice(1).reverse()] : P;
  }
  const n = c.k === 'l' ? 1 : Math.max(2, Math.ceil((c.e - c.s) / 0.12));
  const o: V2[] = [];
  for (let i = 0; i < n; i++) o.push(point(c, rev ? 1 - i / n : i / n));
  return o;
};
const areaOf = (p: V2[]) => {
  let s = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i],
      b = p[(i + 1) % p.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
};
/** True if point p is inside the polygon. */
export function inside(p: V2, poly: V2[]): boolean {
  let r = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i],
      b = poly[j];
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) r = !r;
  }
  return r;
}
function seedIn(poly: V2[], holes: V2[][]): V2 {
  let best: V2 = poly[0],
    w = -1;
  const ys = poly.map(p => p[1]),
    lo = Math.min(...ys),
    hi = Math.max(...ys);
  for (let k = 1; k < 24; k++) {
    const y = lo + ((hi - lo) * (k + 0.137)) / 24.3,
      xs: number[] = [];
    for (const P of [poly, ...holes])
      for (let i = 0; i < P.length; i++) {
        const a = P[i],
          b = P[(i + 1) % P.length];
        if (a[1] > y !== b[1] > y) xs.push(a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]));
      }
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2)
      if (xs[i + 1] - xs[i] > w) {
        w = xs[i + 1] - xs[i];
        best = [(xs[i] + xs[i + 1]) / 2, y];
      }
  }
  return best;
}

/** `toggles` are points the person clicked to flip a region on or off. */
export function regionsOf(ents: Entity[], toggles: V2[] = []): { regions: Region[]; outlines: Outline[] } {
  ents = ents.filter(e => !e.con); // construction pieces never make an area
  let curves = split(toCurves(ents));
  const V: V2[] = [];
  const vid = (p: V2) => {
    let i = V.findIndex(q => near(p, q, EPS * 5));
    if (i < 0) i = V.push(p) - 1;
    return i;
  };
  // dangling ends can never bound an area, so peel them off first
  for (;;) {
    const deg = new Map<number, number>();
    for (const c of curves)
      for (const p of [c.a, c.b]) {
        const i = vid(p);
        deg.set(i, (deg.get(i) || 0) + 1);
      }
    const n = curves.filter(c => deg.get(vid(c.a))! > 1 && deg.get(vid(c.b))! > 1);
    if (n.length === curves.length) break;
    curves = n;
  }
  const halves: Half[] = [],
    from = new Map<number, Half[]>();
  for (const c of curves) {
    const mk = (rev: boolean): Half => {
      const p = rev ? c.b : c.a;
      let ang: number,
        bend = 0;
      if (c.k === 'l') {
        const q = rev ? c.a : c.b;
        ang = Math.atan2(q[1] - p[1], q[0] - p[0]);
      } else if (c.k === 'f') {
        const t = rev ? c.e : c.s,
          d = slopeOn(c.src, t);
        ang = rev ? Math.atan2(-d[1], -d[0]) : Math.atan2(d[1], d[0]);
        bend = (rev ? -1 : 1) * bendOn(c.src, t);
      } else {
        ang = rev ? c.e - Math.PI / 2 : c.s + Math.PI / 2;
        bend = (rev ? -1 : 1) / c.r;
      }
      return { c, rev, from: vid(p), to: vid(rev ? c.a : c.b), ang: norm(ang + 1e-7), bend, twin: null as any };
    };
    const a = mk(false),
      b = mk(true);
    a.twin = b;
    b.twin = a;
    halves.push(a, b);
  }
  for (const h of halves) {
    if (!from.has(h.from)) from.set(h.from, []);
    from.get(h.from)!.push(h);
  }
  for (const l of from.values()) l.sort((a, b) => (Math.abs(a.ang - b.ang) > 1e-5 ? a.ang - b.ang : a.bend - b.bend));
  const walk = (start: Half, pick: (h: Half) => Half): Half[] => {
    const L: Half[] = [];
    let h = start,
      g = 0;
    do {
      L.push(h);
      h.used = true;
      h = pick(h);
    } while (h !== start && g++ < 1e5);
    return L;
  };
  // turning as sharply clockwise as possible at each corner traces the smallest area on the left
  const next = (h: Half) => {
    const l = from.get(h.to)!,
      i = l.indexOf(h.twin);
    return l[(i - 1 + l.length) % l.length];
  };
  const loops: Loop[] = [];
  for (const h of halves)
    if (!h.used) {
      const L = walk(h, next),
        poly = L.flatMap(x => pts(x.c, x.rev));
      L.forEach(x => (x.loop = loops.length));
      loops.push({ segs: L.map(x => ({ c: x.c, rev: x.rev })), area: areaOf(poly), poly });
    }
  const owner = loops.map(() => -1);
  const pos = loops.map((_, i) => i).filter(i => loops[i].area > EPS);
  loops.forEach((l, i) => {
    // a clockwise loop is the outside of some island: find the area it floats in
    if (l.area > EPS) {
      owner[i] = i;
      return;
    }
    let best = -1;
    const mine = new Set(l.segs.map(s => s.c));
    const probe = point(l.segs[0].c, 0.5);
    for (const j of pos)
      if (
        !loops[j].segs.some(s => mine.has(s.c)) &&
        inside(probe, loops[j].poly) &&
        (best < 0 || loops[j].area < loops[best].area)
      )
        best = j;
    owner[i] = best;
  });
  const regions = new Map<number, Region>();
  for (const i of pos) {
    const holes = loops.filter((_, j) => j !== i && owner[j] === i);
    regions.set(i, {
      loop: loops[i],
      holes,
      on: true,
      seed: seedIn(
        loops[i].poly,
        holes.map(h => h.poly),
      ),
      depth: 0,
    });
  }
  for (const [i, r] of regions) {
    let d = 0,
      cur = i; // depth = how many outlines surround it
    for (let g = 0; g < 99; g++) {
      const isl = islandOf(cur);
      if (isl < 0 || owner[isl] < 0) break;
      d++;
      cur = owner[isl];
    }
    r.depth = d;
    r.on = d % 2 === 0;
  }
  function islandOf(i: number): number {
    // the clockwise loop of the connected group containing loop i
    const seen = new Set<number>([i]),
      st = [i];
    while (st.length) {
      const k = st.pop()!;
      for (const h of halves)
        if (h.loop === k) {
          const o = h.twin.loop!;
          if (!seen.has(o)) {
            seen.add(o);
            st.push(o);
          }
        }
    }
    for (const k of seen) if (loops[k].area <= EPS) return k;
    return -1;
  }
  for (const t of toggles)
    for (const r of regions.values()) if (inside(t, r.loop.poly) && !r.holes.some(h => inside(t, h.poly))) r.on = !r.on;
  // outline = edges with "on" to the left and "off" to the right
  const isOn = (l: number) => owner[l] >= 0 && !!regions.get(owner[l])?.on;
  const rim = new Set(halves.filter(h => isOn(h.loop!) && !isOn(h.twin.loop!)));
  for (const h of halves) h.used = false;
  const nextRim = (h: Half) => {
    const l = from.get(h.to)!;
    let i = l.indexOf(h.twin);
    for (let k = 1; k <= l.length; k++) {
      const c = l[(i - k + l.length * 2) % l.length];
      if (rim.has(c)) return c;
    }
    return h;
  };
  const rings: { area: number; poly: V2[]; segs: Seg[] }[] = [];
  for (const h of rim)
    if (!h.used) {
      const L = walk(h, nextRim),
        poly = L.flatMap(x => pts(x.c, x.rev));
      rings.push({ area: areaOf(poly), poly, segs: merge(L.flatMap(x => seg(x.c, x.rev))) });
    }
  const outers = rings.filter(r => r.area > 0);
  const outlines: Outline[] = outers.map(o => ({ outer: o.segs, holes: [] }));
  for (const r of rings)
    if (r.area < 0) {
      let b = -1;
      const p = r.poly[0],
        q = r.poly[1],
        m: V2 = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      outers.forEach((o, i) => {
        if (inside(m, o.poly) && (b < 0 || o.area < outers[b].area)) b = i;
      });
      if (b >= 0) outlines[b].holes.push(r.segs);
    }
  return { regions: [...regions.values()], outlines };
}
export const seg = (c: Curve, rev: boolean): Seg[] => {
  const a = rev ? c.b : c.a,
    b = rev ? c.a : c.b;
  if (c.k === 'l') return [{ t: 'line', a, b }];
  if (c.k === 'a') return [{ t: 'arc', a, m: point(c, 0.5), b }];
  const e = c.src;
  if (e.t === 'spline') return bezierPieces(e, rev ? c.e : c.s, rev ? c.s : c.e).map(p => ({ t: 'bezier', p }));
  return [{ t: 'ellipse', c: e.c, rx: e.rx, ry: e.ry, rot: e.rot, s: c.s, e: c.e, rev }];
};
/** Re-join straight runs that were only split for analysis. */
function merge(s: Seg[]): Seg[] {
  const o: Seg[] = [];
  const join = (p: Seg, q: Seg) => {
    if (p.t !== 'line' || q.t !== 'line') return false;
    const u = [p.b[0] - p.a[0], p.b[1] - p.a[1]],
      v = [q.b[0] - q.a[0], q.b[1] - q.a[1]];
    return (
      Math.abs(u[0] * v[1] - u[1] * v[0]) < 1e-6 * Math.hypot(...u) * Math.hypot(...v) && u[0] * v[0] + u[1] * v[1] > 0
    );
  };
  for (const x of s) {
    const l = o[o.length - 1];
    if (l && join(l, x)) o[o.length - 1] = { t: 'line', a: (l as any).a, b: (x as any).b };
    else o.push(x);
  }
  if (o.length > 2 && join(o[o.length - 1], o[0])) {
    const l = o.pop()! as Extract<Seg, { t: 'line' }>;
    o[0] = { t: 'line', a: l.a, b: (o[0] as Extract<Seg, { t: 'line' }>).b };
  }
  return o;
}
