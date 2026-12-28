// Dimensions placed by hand on a drawing sheet, as in Fusion's drawings: lengths (level, upright or along the line),
// diameters, radii and angles. Each is fixed to the drawing's geometry where it was placed: the corner, middle or
// centre it was snapped to. When the design changes and the views are drawn again, each end finds the same kind of
// point near where it was; its number is always measured from the geometry as it is now. A dimension whose
// geometry has gone is kept and shown as lost (red), so nothing disappears without being seen.
//
// Everything here is in a view's own millimetres (the projected model), never sheet millimetres, so the sheet's
// scale can change freely.
import type { V2 } from './types';

/** A line, an arc of a circle, or a run of points (a curve that isn't a circle), as drawing views have them. */
export type Prim =
  | { t: 'line'; a: V2; b: V2 }
  | { t: 'arc'; c: V2; r: number; s: number; e: number; pts: V2[] }
  | { t: 'poly'; pts: V2[] };
export interface DimView {
  name: string;
  vis: Prim[];
  hid: Prim[];
  min: V2;
  max: V2;
}
/** A point a dimension is fixed to: a line's or curve's end, a line's middle, or a circle's centre. */
export interface Anchor {
  k: 'end' | 'mid' | 'centre';
  p: V2;
}
export type SheetDim = {
  id: string;
  view: string;
  /** The view's extent when this was last fixed to it: if the design grows, points are looked for where they moved to. */
  box?: [V2, V2];
  lost?: boolean;
} & (
  | /** A length between two points: level (h), upright (v) or along the line between them (a). at: where its line sits. */
    { t: 'lin'; a: Anchor; b: Anchor; dir: 'h' | 'v' | 'a'; at: number }
    /** A circle's or arc's diameter; at is where the number sits. */
  | { t: 'dia'; c: V2; r: number; at: V2 }
  /** An arc's or circle's radius; at is where the number sits. */
  | { t: 'rad'; c: V2; r: number; at: V2 }
  /** The angle between two lines, each given by its two ends; at is a point inside the angle, where the arc goes through. */
  | { t: 'ang'; l1: [V2, V2]; l2: [V2, V2]; at: V2 }
);

const d2 = (a: V2, b: V2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const TAU = Math.PI * 2;

/** Every point in a view a dimension can be fixed to. */
export function anchors(v: DimView): Anchor[] {
  const out: Anchor[] = [];
  const add = (k: Anchor['k'], p: V2) => {
    if (!out.some(q => q.k === k && d2(q.p, p) < 1e-6)) out.push({ k, p });
  };
  for (const p of [...v.vis, ...v.hid]) {
    if (p.t === 'line') {
      add('end', p.a);
      add('end', p.b);
      add('mid', [(p.a[0] + p.b[0]) / 2, (p.a[1] + p.b[1]) / 2]);
    } else if (p.t === 'arc') {
      add('centre', p.c);
      if (p.e - p.s < TAU - 1e-6) {
        add('end', p.pts[0]);
        add('end', p.pts[p.pts.length - 1]);
      }
    } else {
      add('end', p.pts[0]);
      add('end', p.pts[p.pts.length - 1]);
    }
  }
  return out;
}
/** Circles and arcs of a view (full circles once, however the view split them). */
export function circles(v: DimView): { c: V2; r: number }[] {
  const out: { c: V2; r: number }[] = [];
  for (const p of [...v.vis, ...v.hid])
    if (p.t === 'arc' && !out.some(q => d2(q.c, p.c) < 1e-6 && Math.abs(q.r - p.r) < 1e-6))
      out.push({ c: p.c, r: p.r });
  return out;
}
/** Straight lines of a view. */
export const lines = (v: DimView) => [...v.vis, ...v.hid].filter(p => p.t === 'line') as Extract<Prim, { t: 'line' }>[];

/** How near a point has to be to count as the same one after the design changes: a small share of the view. */
const near = (v: DimView) => Math.max(0.05, 0.004 * Math.hypot(v.max[0] - v.min[0], v.max[1] - v.min[1]));

/**
 * Fixes a dimension to the views as they are drawn now: each end goes to the nearest point of the same kind within
 * reach. lost is set if one can't be found (its old place is kept, so it shows where it was).
 */
export function reattach(d: SheetDim, views: DimView[]): SheetDim {
  const v = views.find(x => x.name === d.view);
  if (!v) return { ...d, lost: true };
  const r = reattachIn(d, v, true);
  // a point may have moved with the outline (a part made wider): look where it would be now, then where it was
  return (r.lost ? reattachIn(d, v, false) : r) as SheetDim;
}
function reattachIn(d: SheetDim, v: DimView, scaled: boolean): SheetDim {
  const tol = near(v),
    box: [V2, V2] = [v.min, v.max],
    old = d.box ?? box,
    map = (p: V2): V2 =>
      scaled
        ? ([0, 1].map(i => {
            const w = old[1][i] - old[0][i];
            return w > 1e-9
              ? v.min[i] + ((p[i] - old[0][i]) / w) * (v.max[i] - v.min[i])
              : p[i] + (v.min[i] - old[0][i]);
          }) as V2)
        : p;
  d = {
    ...d,
    box,
    // the dimension's own place (its line, or its number) moves with the outline too
    ...(d.t === 'lin'
      ? {
          a: { ...d.a, p: map(d.a.p) },
          b: { ...d.b, p: map(d.b.p) },
          at: d.dir === 'h' ? map([0, d.at])[1] : d.dir === 'v' ? map([d.at, 0])[0] : d.at,
        }
      : {}),
    ...(d.t === 'dia' || d.t === 'rad' ? { c: map(d.c), at: map(d.at) } : {}),
    ...(d.t === 'ang' ? { l1: d.l1.map(map) as [V2, V2], l2: d.l2.map(map) as [V2, V2], at: map(d.at) } : {}),
  } as SheetDim;
  if (d.t === 'lin') {
    const all = anchors(v),
      find = (a: Anchor) => {
        let best: Anchor | null = null,
          bd = tol;
        for (const q of all)
          if (q.k === a.k && d2(q.p, a.p) <= bd) {
            bd = d2(q.p, a.p);
            best = q;
          }
        return best;
      },
      a = find(d.a),
      b = find(d.b);
    return a && b ? { ...d, a, b, lost: false } : { ...d, lost: true };
  }
  if (d.t === 'dia' || d.t === 'rad') {
    let best: { c: V2; r: number } | null = null,
      bd = Infinity;
    for (const c of circles(v)) {
      if (d2(c.c, d.c) > tol) continue; // the same centre; the nearest size there (a hole made bigger is still the hole)
      const e = d2(c.c, d.c) + Math.abs(c.r - d.r) * 0.01;
      if (e <= bd) [bd, best] = [e, c];
    }
    return best ? { ...d, c: best.c, r: best.r, lost: false } : { ...d, lost: true };
  }
  const L = lines(v),
    find = (l: [V2, V2]) => {
      let best: [V2, V2] | null = null,
        bd = tol * 2;
      for (const q of L) {
        const e = Math.min(d2(q.a, l[0]) + d2(q.b, l[1]), d2(q.b, l[0]) + d2(q.a, l[1]));
        if (e <= bd)
          [bd, best] = [e, d2(q.a, l[0]) + d2(q.b, l[1]) <= d2(q.b, l[0]) + d2(q.a, l[1]) ? [q.a, q.b] : [q.b, q.a]];
      }
      return best;
    },
    l1 = find(d.l1),
    l2 = find(d.l2);
  return l1 && l2 ? { ...d, l1, l2, lost: false } : { ...d, lost: true };
}

/** Where two lines (taken as endless) cross; null if they are parallel. */
export function crossing(l1: [V2, V2], l2: [V2, V2]): V2 | null {
  const [p, q] = l1,
    [r, s] = l2,
    d1: V2 = [q[0] - p[0], q[1] - p[1]],
    d2_: V2 = [s[0] - r[0], s[1] - r[1]],
    den = d1[0] * d2_[1] - d1[1] * d2_[0];
  if (Math.abs(den) < 1e-12 * Math.hypot(...d1) * Math.hypot(...d2_)) return null;
  const t = ((r[0] - p[0]) * d2_[1] - (r[1] - p[1]) * d2_[0]) / den;
  return [p[0] + d1[0] * t, p[1] + d1[1] * t];
}
/**
 * The two rays of an angle dimension, from where the lines cross: each line's direction, pointing to the side of
 * the crossing that `at` (a point inside the angle) is on.
 */
export function angleRays(d: Extract<SheetDim, { t: 'ang' }>): { o: V2; u: V2; w: V2 } | null {
  const o = crossing(d.l1, d.l2);
  if (!o) return null;
  const dir = (l: [V2, V2]): V2 => {
    const x = l[1][0] - l[0][0],
      y = l[1][1] - l[0][1],
      n = Math.hypot(x, y);
    return [x / n, y / n];
  };
  let u = dir(d.l1),
    w = dir(d.l2);
  const a: V2 = [d.at[0] - o[0], d.at[1] - o[1]];
  // at sits inside the angle: it is on u's side across w's line, and on w's side across u's line
  const crossZ = (p: V2, q: V2) => p[0] * q[1] - p[1] * q[0];
  if (Math.sign(crossZ(w, a)) !== Math.sign(crossZ(w, u))) u = [-u[0], -u[1]];
  if (Math.sign(crossZ(u, a)) !== Math.sign(crossZ(u, w))) w = [-w[0], -w[1]];
  return { o, u, w };
}

/** What a dimension measures, in millimetres (or degrees for an angle). NaN if it can't be measured. */
export function measure(d: SheetDim): number {
  if (d.t === 'lin')
    return d.dir === 'h'
      ? Math.abs(d.b.p[0] - d.a.p[0])
      : d.dir === 'v'
        ? Math.abs(d.b.p[1] - d.a.p[1])
        : d2(d.a.p, d.b.p);
  if (d.t === 'dia') return 2 * d.r;
  if (d.t === 'rad') return d.r;
  const r = angleRays(d);
  if (!r) return NaN;
  return (Math.acos(Math.max(-1, Math.min(1, r.u[0] * r.w[0] + r.u[1] * r.w[1]))) * 180) / Math.PI;
}

/** A dimension's lines, arrowheads and number, in view millimetres, ready to draw at any scale. */
export interface Drawn {
  lines: [V2, V2][];
  /** Filled arrowheads: tip, then the two back corners. */
  heads: [V2, V2, V2][];
  text: { at: V2; s: string; rot: number };
}
/**
 * Draws a dimension. k is sheet millimetres per view millimetre (so gaps, arrows and text come out the same size
 * on paper at any scale); label turns the measured number into words (units, ⌀, R, °).
 */
export function drawDim(d: SheetDim, k: number, label: (d: SheetDim, v: number) => string): Drawn {
  const P = 1 / k, // one sheet millimetre, in view millimetres
    gap = 1 * P,
    over = 1.6 * P,
    head = 2.6 * P,
    wide = 0.9 * P,
    lines: [V2, V2][] = [],
    heads: [V2, V2, V2][] = [];
  const arrow = (tip: V2, back: V2) => {
    const x = back[0] - tip[0],
      y = back[1] - tip[1],
      n = Math.hypot(x, y) || 1,
      ux = x / n,
      uy = y / n;
    heads.push([
      tip,
      [tip[0] + ux * head - uy * wide, tip[1] + uy * head + ux * wide],
      [tip[0] + ux * head + uy * wide, tip[1] + uy * head - ux * wide],
    ]);
  };
  const v = measure(d),
    s = label(d, v);
  if (d.t === 'lin') {
    const A = d.a.p,
      B = d.b.p;
    let n: V2, // the direction from the measured points out to the dimension line
      a: V2,
      b: V2; // the dimension line's two ends
    if (d.dir === 'h') {
      a = [A[0], d.at];
      b = [B[0], d.at];
    } else if (d.dir === 'v') {
      a = [d.at, A[1]];
      b = [d.at, B[1]];
    } else {
      const L = d2(A, B) || 1,
        nx = -(B[1] - A[1]) / L,
        ny = (B[0] - A[0]) / L;
      a = [A[0] + nx * d.at, A[1] + ny * d.at];
      b = [B[0] + nx * d.at, B[1] + ny * d.at];
    }
    for (const [from, to] of [
      [A, a],
      [B, b],
    ] as [V2, V2][]) {
      const x = to[0] - from[0],
        y = to[1] - from[1],
        L = Math.hypot(x, y);
      n = L > 1e-9 ? [x / L, y / L] : [0, 0];
      if (L > gap)
        lines.push([
          [from[0] + n[0] * gap, from[1] + n[1] * gap],
          [to[0] + n[0] * over, to[1] + n[1] * over],
        ]);
    }
    lines.push([a, b]);
    const L = d2(a, b);
    if (L > 1e-9) {
      arrow(a, b);
      arrow(b, a);
    }
    let rot = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
    if (rot > 90.001) rot -= 180;
    if (rot <= -90.001) rot += 180;
    const r = (rot * Math.PI) / 180,
      // the number sits just off the line, on the side away from the part
      m: V2 = [(a[0] + b[0]) / 2 - Math.sin(r) * 1.2 * P, (a[1] + b[1]) / 2 + Math.cos(r) * 1.2 * P];
    return { lines, heads, text: { at: m, s, rot } };
  }
  if (d.t === 'dia' || d.t === 'rad') {
    const x = d.at[0] - d.c[0],
      y = d.at[1] - d.c[1],
      L = Math.hypot(x, y) || 1,
      u: V2 = [x / L, y / L],
      rim: V2 = [d.c[0] + u[0] * d.r, d.c[1] + u[1] * d.r];
    if (d.t === 'dia') {
      // a line right across, arrows on the circle at both sides, carried out to the number
      const far: V2 = [d.c[0] - u[0] * d.r, d.c[1] - u[1] * d.r];
      lines.push([far, L > d.r ? d.at : rim]);
      arrow(rim, d.c);
      arrow(far, d.c);
    } else {
      lines.push([d.c, L > d.r ? d.at : rim]);
      arrow(rim, d.c);
    }
    const side = u[0] >= 0 ? 1 : -1;
    lines.push([d.at, [d.at[0] + side * Math.max(6 * P, s.length * 2.1 * P), d.at[1]]]);
    return {
      lines,
      heads,
      text: { at: [d.at[0] + side * Math.max(3 * P, s.length * 1.05 * P), d.at[1] + 1.2 * P], s, rot: 0 },
    };
  }
  const R = angleRays(d);
  if (!R) return { lines, heads, text: { at: d.at, s, rot: 0 } };
  const rad = Math.max(d2(R.o, d.at), 3 * P),
    a0 = Math.atan2(R.u[1], R.u[0]),
    sweep = (v * Math.PI) / 180,
    // which way round from u reaches w
    turn = R.u[0] * R.w[1] - R.u[1] * R.w[0] >= 0 ? 1 : -1,
    pt = (t: number): V2 => [R.o[0] + rad * Math.cos(a0 + turn * t), R.o[1] + rad * Math.sin(a0 + turn * t)],
    n = Math.max(8, Math.ceil(sweep / 0.08));
  for (let i = 0; i < n; i++) lines.push([pt((sweep * i) / n), pt((sweep * (i + 1)) / n)]);
  // extension lines from the drawn lines out to the arc, when the arc lies beyond them
  for (const [l, dir] of [
    [d.l1, R.u],
    [d.l2, R.w],
  ] as [[V2, V2], V2][]) {
    const far = Math.max(...l.map(p => (p[0] - R.o[0]) * dir[0] + (p[1] - R.o[1]) * dir[1]));
    if (rad > far + gap)
      lines.push([
        [R.o[0] + dir[0] * (far + gap), R.o[1] + dir[1] * (far + gap)],
        [R.o[0] + dir[0] * (rad + over), R.o[1] + dir[1] * (rad + over)],
      ]);
  }
  const e0 = pt(0),
    e1 = pt(sweep),
    tang = (t: number): V2 => [-Math.sin(a0 + turn * t) * turn, Math.cos(a0 + turn * t) * turn];
  arrow(e0, [e0[0] + tang(0)[0], e0[1] + tang(0)[1]]);
  arrow(e1, [e1[0] - tang(sweep)[0], e1[1] - tang(sweep)[1]]);
  const mid = pt(sweep / 2),
    out: V2 = [(mid[0] - R.o[0]) / rad, (mid[1] - R.o[1]) / rad];
  return { lines, heads, text: { at: [mid[0] + out[0] * 2.4 * P, mid[1] + out[1] * 2.4 * P], s, rot: 0 } };
}
