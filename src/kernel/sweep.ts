// Loft and sweep: solids made from several sketches.
//
// A loft node's children are its profiles, in order, plus at most one sketch kept as lines (a centre line).
// A sweep node's children are, in order: the profile, the path, and optionally a guide rail.
// Every child is a sketch placed relative to the loft or sweep node, so the whole thing moves as one part.
//
// The engine does the exact work (BRepOffsetAPI_ThruSections for lofts, BRepOffsetAPI_MakePipeShell for sweeps).
// What is worked out here is what the engine needs and doesn't offer: which way round the path goes, the
// profile's own frame for parallel sweeps, a twist guide, and the size law that makes a guide rail work.
import * as replicad from 'replicad';
import type { Built, EdgeInfo, Node, V2, V3 } from '../shared/types';
import { regionsOf, seg, toCurves, type Seg } from '../shared/sketch2d';
import { pathOf, samplePath, startNear, trimPath, type Path } from '../shared/paths';
import { guidedLoft, type End } from './loftguide';
import { place, solid } from './build';

type S = any; // replicad's shape types fight more than they help here

/** One sketch curve as an engine edge, flat in its sketch at z = 0. */
export function edgeOf(s: Seg) {
  if (s.t === 'line') return replicad.makeLine([...s.a, 0], [...s.b, 0]);
  if (s.t === 'arc') return replicad.makeThreePointArc([...s.a, 0], [...s.m, 0], [...s.b, 0]);
  if (s.t === 'bezier') return replicad.makeBezierCurve(s.p.map(p => [p[0], p[1], 0] as V3));
  // an elliptical arc: the engine wants the long radius first, so a tall ellipse is turned a quarter
  const tall = s.ry > s.rx,
    rot = tall ? s.rot + Math.PI / 2 : s.rot,
    shift = tall ? -Math.PI / 2 : 0,
    e = replicad.makeEllipseArc(
      Math.max(s.rx, s.ry),
      Math.min(s.rx, s.ry),
      s.s + shift,
      s.e + shift,
      [s.c[0], s.c[1], 0],
      [0, 0, 1],
      [Math.cos(rot), Math.sin(rot), 0],
    );
  // followed from e to s: the same curve, run the other way, so a path keeps its direction
  return s.rev ? ((replicad as any).cast(e.wrapped.Reversed()) as typeof e) : e;
}
export const wireOf = (segs: Seg[]) => replicad.assembleWire(segs.map(edgeOf));

// ---- placing a child sketch: its own 2D coordinates to the parent's 3D space ----
const rot = (q: number[], v: V3): V3 => {
  const [x, y, z, w] = q,
    ix = w * v[0] + y * v[2] - z * v[1],
    iy = w * v[1] + z * v[0] - x * v[2],
    iz = w * v[2] + x * v[1] - y * v[0],
    iw = -x * v[0] - y * v[1] - z * v[2];
  return [
    ix * w + iw * -x + iy * -z - iz * -y,
    iy * w + iw * -y + iz * -x - ix * -z,
    iz * w + iw * -z + ix * -y - iy * -x,
  ];
};
const conj = (q: number[]) => [-q[0], -q[1], -q[2], q[3]];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const unit = (a: V3) => mul(a, 1 / len(a));
/** A point of a child sketch, in the parent's space. */
export const out = (n: Node, p: V2): V3 => add(n.pos, rot(n.q, [p[0], p[1], 0]));
/** A point in the parent's space, as a point of the child sketch's plane (dropping its height above it). */
const into = (n: Node, p: V3): V2 => {
  const v = rot(conj(n.q), sub(p, n.pos));
  return [v[0], v[1]];
};
export const normalOf = (n: Node) => rot(n.q, [0, 0, 1]);
/** An engine shape moved from a child sketch's space into the parent's. */
function placed<T>(s: T, n: Node): T {
  const [x, y, z, w] = n.q,
    a = (2 * Math.acos(Math.min(1, Math.abs(w))) * 180) / Math.PI,
    sg = w < 0 ? -1 : 1;
  let o = (s as any).clone();
  if (a > 1e-6) o = o.rotate(a, [0, 0, 0], [x * sg, y * sg, z * sg]);
  return o.translate(n.pos);
}

// ---- profiles ----
export interface Profile {
  outer: Seg[];
  holes: Seg[][];
  /** Centre of the outer outline's area, in the sketch's own coordinates. */
  c: V2;
  /** Centres of the holes. */
  hc: V2[];
}
function centreOf(segs: Seg[]): { c: V2; area: number } {
  const { pts } = samplePath({ segs, closed: true }, 0.05);
  let a = 0,
    cx = 0,
    cy = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i],
      [x1, y1] = pts[i + 1],
      k = x0 * y1 - x1 * y0;
    a += k;
    cx += (x0 + x1) * k;
    cy += (y0 + y1) * k;
  }
  return { c: [cx / (3 * a), cy / (3 * a)], area: a / 2 };
}
/** A sketch's closed area to loft or sweep: the biggest one, if it has several. */
export function profileOf(n: Node): Profile {
  const { outlines } = regionsOf(n.params.entities || [], n.params.toggles || []);
  if (!outlines.length) throw new Error(`"${n.name || 'Sketch'}" has no closed area to use as a profile.`);
  const best = outlines.map(o => ({ o, ...centreOf(o.outer) })).sort((a, b) => Math.abs(b.area) - Math.abs(a.area))[0];
  return { outer: best.o.outer, holes: best.o.holes, c: best.c, hc: best.o.holes.map(h => centreOf(h).c) };
}
/** A sketch kept as lines, as one chain: an open path, or a closed one. */
export function chainOf(n: Node): Path {
  const p = pathOf(n.params.entities || []);
  if (p) return p;
  const { outlines } = regionsOf(n.params.entities || [], n.params.toggles || []);
  if (outlines.length === 1 && !outlines[0].holes.length) return { segs: outlines[0].outer, closed: true };
  throw new Error(`"${n.name || 'Path'}" needs to be one connected line, with no branches or gaps.`);
}

/** Holes of several profiles paired up by where they sit in their profile (nearest centre first). */
export function pairHoles(ps: { p: Profile; n: Node }[]): number[][] | null {
  const k = ps[0].p.holes.length;
  if (!k || ps.some(x => x.p.holes.length !== k)) return null;
  const rel = (x: { p: Profile; n: Node }, i: number) => sub(out(x.n, x.p.hc[i]), out(x.n, x.p.c));
  const order: number[][] = [ps[0].p.holes.map((_, i) => i)];
  for (let j = 1; j < ps.length; j++) {
    const prev = order[j - 1],
      left = new Set(ps[j].p.holes.map((_, i) => i)),
      row: number[] = [];
    for (const i of prev) {
      let best = -1,
        bd = Infinity;
      for (const m of left) {
        const d = len(sub(rel(ps[j], m), rel(ps[j - 1], i)));
        if (d < bd) [bd, best] = [d, m];
      }
      left.delete(best);
      row.push(best);
    }
    order.push(row);
  }
  return order;
}

// ---- loft ----
/**
 * Loft through the profiles in order. Options (node.params): ruled (straight sides between profiles),
 * closed (back round to the first), tip (finish in a point this far past the last profile, mm).
 * With a centre line among the children, the loft follows it.
 */
export function loft(node: Node): S {
  const kids = (node.children || []).filter(k => !k.off && k.type === 'sketch'),
    lines = kids.filter(k => k.params.op === 'lines'),
    ps = kids.filter(k => k.params.op !== 'lines').map(n => ({ n, p: profileOf(n) })),
    tip = +node.params.tip || 0,
    ruled = !!+node.params.ruled,
    closed = !!+node.params.closed && !tip,
    // a lines sketch is a centre line unless asked to be a guide rail; two or more are always rails
    asRails = node.params.lines === 'rails' || lines.length > 1,
    line = asRails ? [] : lines,
    rails = asRails ? lines : [],
    end = (k: 'start' | 'end'): End => {
      const kind = (node.params[k] || 'free') as End['kind'],
        snap = node.params[k + 'Body'];
      return {
        kind,
        w: node.params[k + 'w'] === undefined ? 1 : +node.params[k + 'w'],
        ang: +node.params[k + 'a'] || 0,
        body: kind === 'face' && snap?.n ? place(solid(snap.n).shape, { pos: snap.pos, q: snap.q }) : undefined,
      };
    },
    start = end('start'),
    finish = end('end');
  if (rails.length || start.kind !== 'free' || finish.kind !== 'free') {
    if (closed)
      throw new Error("A loft that goes back to the first profile has no start or end, and can't take rails.");
    if (tip && finish.kind !== 'free')
      throw new Error('A loft that ends in a point has no last profile to arrive at. Set the end to Free.');
    if (!(start.w > 0) || !(finish.w > 0)) throw new Error('How strongly it starts or ends has to be more than 0.');
    let endPoint: V3 | undefined;
    if (tip) {
      const last = ps[ps.length - 1],
        c = out(last.n, last.p.c);
      let d = normalOf(last.n);
      if (ps.length > 1 && dot(d, sub(c, out(ps[ps.length - 2].n, ps[ps.length - 2].p.c))) < 0) d = mul(d, -1);
      endPoint = add(c, mul(d, tip));
    }
    return guidedLoft(ps, { start, end: finish, rails, tip: endPoint });
  }
  if (ps.length < (tip ? 1 : 2)) throw new Error('A loft needs at least two profiles, or one and a point.');
  const holes = pairHoles(ps);
  let endPoint: V3 | undefined;
  if (tip) {
    const last = ps[ps.length - 1],
      c = out(last.n, last.p.c);
    let d = normalOf(last.n);
    if (ps.length > 1 && dot(d, sub(c, out(ps[ps.length - 2].n, ps[ps.length - 2].p.c))) < 0) d = mul(d, -1);
    endPoint = add(c, mul(d, tip));
  }
  const through = (pick: (x: { n: Node; p: Profile }, j: number) => Seg[]): S => {
    const ws = ps.map((x, j) => placed(wireOf(pick(x, j)), x.n));
    if (line.length) return alongLine(ws, line[0], out(ps[0].n, ps[0].p.c), closed);
    return replicad.loft(closed ? [...ws, ws[0]] : ws, { ruled, ...(endPoint ? { endPoint } : {}) } as any);
  };
  let s = through(x => x.p.outer);
  if (holes && !tip) for (let h = 0; h < holes[0].length; h++) s = s.cut(through((x, j) => x.p.holes[holes[j][h]]));
  return s;
}
/** Profiles carried along a centre line (the engine's pipe shell with several sections). */
function alongLine(ws: any[], line: Node, start: V3, closed: boolean): S {
  const oc = replicad.getOC();
  const path = startNear(chainOf(line), into(line, start)),
    spine = placed(wireOf(path.segs), line);
  const b = new oc.BRepOffsetAPI_MakePipeShell(spine.wrapped);
  try {
    b.SetMode(false); // corrected Frenet: the profiles turn as little as possible along the line
    for (const w of closed ? [...ws, ws[0]] : ws) b.Add(w.wrapped, false, false);
    b.Build();
    if (!b.IsDone()) throw new Error("These profiles can't be carried along that centre line.");
    b.MakeSolid();
    return (replicad as any).cast(b.Shape());
  } finally {
    b.delete();
  }
}

// ---- sweep ----
/**
 * Sweep the profile (first child) along the path (second child). Options (node.params):
 * orient 'perp' (the profile turns with the path) or 'parallel' (it keeps facing the same way);
 * dist, the share of the path to go along (0 to 1); twist, degrees turned by the end; scale, its size at the end.
 * A third child is a guide rail: the profile turns to keep touching it and grows or shrinks to reach it.
 */
export function sweep(node: Node): S {
  const kids = (node.children || []).filter(k => !k.off && k.type === 'sketch');
  if (kids.length < 2) throw new Error('A sweep needs a profile and a path.');
  const [pn, path, rail] = kids,
    p = profileOf(pn),
    twist = +node.params.twist || 0,
    scale = node.params.scale === undefined ? 1 : +node.params.scale,
    dist = node.params.dist === undefined ? 1 : Math.min(1, Math.max(0.001, +node.params.dist)),
    parallel = node.params.orient === 'parallel';
  if (rail && twist) throw new Error('A guide rail sets the turn already, so leave the twist at 0.');
  if (rail && scale !== 1) throw new Error('A guide rail sets the size already, so leave the end size at 1.');
  if (!(scale > 0)) throw new Error('The end size has to be more than 0.');
  let route = startNear(chainOf(path), into(path, out(pn, p.c)));
  if (dist < 1) route = trimPath(route, dist);
  const spine = placed(wireOf(route.segs), path),
    { pts, at } = samplePath(route, 0.25),
    P = pts.map(q => out(path, q));
  if (route.closed && (twist || scale !== 1))
    throw new Error("A path that closes on itself can't twist or change size, or the ends wouldn't meet.");
  const one = (segs: Seg[]): S => {
    const oc = replicad.getOC(),
      b = new oc.BRepOffsetAPI_MakePipeShell(spine.wrapped),
      w = placed(wireOf(segs), pn),
      own: any[] = [];
    try {
      if (parallel) b.SetMode(replicad.makeAx2(out(pn, p.c), normalOf(pn), rot(pn.q, [1, 0, 0])));
      else if (rail) b.SetMode(railWire(rail).wrapped, false, oc.BRepFill_TypeOfContact.BRepFill_NoContact);
      else if (twist)
        b.SetMode(
          twistGuide(P, at, twist, Math.max(1, size(p))).wrapped,
          false,
          oc.BRepFill_TypeOfContact.BRepFill_NoContact,
        );
      else b.SetMode(false);
      // a sharp corner in the path is mitred, as a pipe bent at a joint would be
      if (!parallel) b.SetTransitionMode(oc.BRepBuilderAPI_TransitionMode.BRepBuilderAPI_RightCorner);
      const law = rail ? railLaw(P, at, railPoints(rail)) : scale !== 1 ? linearLaw(scale) : null;
      if (law) {
        own.push(law);
        b.SetLaw(w.wrapped, law, false, true);
      } else b.Add(w.wrapped, false, true);
      b.Build();
      if (!b.IsDone())
        throw new Error(
          "The profile can't follow that path. Check the path doesn't bend tighter than the profile is wide.",
        );
      b.MakeSolid();
      return (replicad as any).cast(b.Shape());
    } finally {
      b.delete();
    }
  };
  let s = one(p.outer);
  for (const h of p.holes) s = s.cut(one(h));
  if (!(Math.abs(replicad.measureVolume(s)) > 1e-9)) throw new Error('The sweep came out empty.');
  return s;
}
const size = (p: Profile) => {
  const { pts } = samplePath({ segs: p.outer, closed: true }, 1);
  return Math.max(...pts.map(q => Math.hypot(q[0] - p.c[0], q[1] - p.c[1])));
};
function linearLaw(end: number) {
  const oc = replicad.getOC(),
    law = new oc.Law_Linear();
  law.Set(0, 1, 1, end);
  return law.Trim(0, 1, 1e-9);
}
/**
 * A guide curve that winds round the path, `turn` degrees by the end, at distance r. The engine points the
 * profile at it, so the profile twists evenly along the path's length. The frame it winds in is the one that
 * turns least (double reflection), so a twist of 0 matches a plain sweep.
 */
function twistGuide(P: V3[], at: number[], turn: number, r: number) {
  const T = P.map((_, i) => unit(sub(P[Math.min(P.length - 1, i + 1)], P[Math.max(0, i - 1)])));
  let U = cross(T[0], Math.abs(T[0][2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]);
  U = unit(cross(U, T[0]));
  const L = at[at.length - 1],
    G: V3[] = [];
  for (let i = 0; i < P.length; i++) {
    if (i) {
      // double reflection (Wang et al. 2008): carries U from point i-1 to point i without spin
      const v1 = sub(P[i], P[i - 1]),
        c1 = dot(v1, v1);
      if (c1 > 1e-18) {
        const UL = sub(U, mul(v1, (2 / c1) * dot(v1, U))),
          TL = sub(T[i - 1], mul(v1, (2 / c1) * dot(v1, T[i - 1]))),
          v2 = sub(T[i], TL),
          c2 = dot(v2, v2);
        U = c2 > 1e-18 ? sub(UL, mul(v2, (2 / c2) * dot(v2, UL))) : UL;
        U = unit(sub(U, mul(T[i], dot(U, T[i]))));
      }
    }
    const V = cross(T[i], U),
      a = ((turn * Math.PI) / 180) * (at[i] / L);
    G.push(add(P[i], add(mul(U, r * Math.cos(a)), mul(V, r * Math.sin(a)))));
  }
  return replicad.assembleWire([replicad.makeBSplineApproximation(thin(G), { tolerance: 1e-5, degMax: 8 } as any)]);
}
/** Every few points, so a fitted curve isn't asked to pass through thousands. */
const thin = (G: V3[]) => {
  const k = Math.max(1, Math.floor(G.length / 400));
  return G.filter((_, i) => i % k === 0 || i === G.length - 1);
};
const railWire = (rail: Node) => placed(wireOf(chainOf(rail).segs), rail);
const railPoints = (rail: Node): V3[] => samplePath(chainOf(rail), 0.1).pts.map(q => out(rail, q));
/**
 * How big the profile must be at each point along the path for its edge to reach the rail: the distance from the
 * path to where the rail crosses the path's square-on plane there, over that distance at the start.
 */
function railLaw(P: V3[], at: number[], R: V3[]) {
  const oc = replicad.getOC(),
    L = at[at.length - 1],
    n = 64,
    vals: [number, number][] = [];
  const tangent = (i: number) => unit(sub(P[Math.min(P.length - 1, i + 1)], P[Math.max(0, i - 1)]));
  /** Distance from the path, d along it, to where the rail crosses the path's square-on plane there. */
  const reach = (d: number) => {
    let i = at.findIndex(a => a >= d - 1e-12);
    if (i < 1) i = 1;
    const f = Math.min(1, Math.max(0, (d - at[i - 1]) / (at[i] - at[i - 1] || 1))),
      p = add(P[i - 1], mul(sub(P[i], P[i - 1]), f)),
      T = unit(add(mul(tangent(i - 1), 1 - f), mul(tangent(i), f)));
    let bd = Infinity;
    for (let k = 0; k + 1 < R.length; k++) {
      const a = dot(sub(R[k], p), T),
        b = dot(sub(R[k + 1], p), T);
      if (a * b > 0 || a === b) continue; // this piece of the rail doesn't cross the plane
      const q = add(R[k], mul(sub(R[k + 1], R[k]), a / (a - b)));
      bd = Math.min(bd, len(sub(q, p)));
    }
    if (bd === Infinity)
      throw new Error("The guide rail has to run alongside the whole path. It doesn't reach part of it.");
    return bd;
  };
  const r0 = reach(0);
  if (!(r0 > 1e-6)) throw new Error('The guide rail has to start away from the path, at the edge of the profile.');
  for (let j = 0; j <= n; j++) vals.push([j / n, reach((L * j) / n) / r0]);
  const arr = new oc.NCollection_Array1_gp_Pnt2d(1, vals.length);
  vals.forEach(([u, v], i) => arr.SetValue(i + 1, new oc.gp_Pnt2d(u, v)));
  const law = new oc.Law_Interpol();
  law.Set(arr, false);
  return law;
}

/**
 * A sketch kept as lines (a path, rail or centre line): drawn as its curves, with nothing solid. Each drawn piece is
 * one edge, so it can be picked like the edges of a part.
 */
export function linesBuilt(node: Node, key: string): Built {
  const lines: number[] = [],
    edges: EdgeInfo[] = [],
    lo: V3 = [Infinity, Infinity, Infinity],
    hi: V3 = [-Infinity, -Infinity, -Infinity];
  for (const c of toCurves((node.params.entities || []).filter((e: any) => !e.con))) {
    const { pts, at } = samplePath({ segs: seg(c, false), closed: false }, 0.5),
      start = lines.length / 3;
    for (let i = 0; i + 1 < pts.length; i++) lines.push(pts[i][0], pts[i][1], 0, pts[i + 1][0], pts[i + 1][1], 0);
    for (const p of pts)
      for (let k = 0; k < 2; k++) {
        lo[k] = Math.min(lo[k], p[k]);
        hi[k] = Math.max(hi[k], p[k]);
      }
    const a: V3 = [...pts[0], 0],
      b: V3 = [...pts[pts.length - 1], 0],
      m: V3 = [...pts[Math.floor(pts.length / 2)], 0],
      d = unit(sub(b, a).some(x => x) ? sub(b, a) : [1, 0, 0]);
    edges.push({
      start,
      count: (pts.length - 1) * 2,
      kind: c.k === 'l' ? 'line' : 'curve',
      m,
      a,
      b,
      len: at[at.length - 1],
      ref: { k: 'edge', n: [0, 0, 1], p: m, d },
    });
  }
  if (!edges.length) {
    lo.fill(0);
    hi.fill(0);
  }
  lo[2] = hi[2] = 0;
  return {
    id: node.id,
    key,
    pos: new Float32Array(),
    nor: new Float32Array(),
    idx: new Uint32Array(),
    lines: new Float32Array(lines),
    faces: [],
    edges,
    min: lo,
    max: hi,
    volume: 0,
    area: 0,
    errors: [],
    wire: true,
  };
}
