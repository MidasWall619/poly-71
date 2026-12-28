// Lofts that do more than the engine's own loft: follow guide rails, and leave or arrive in a set way (straight out
// of the profile, or carrying smoothly on from the part the profile sits on).
//
// The profiles are matched point for point (corner to corner where they have the same number of pieces, otherwise
// evenly round). Each matched point then travels from profile to profile along a smooth curve (cubic Hermite, with
// the slopes of a Catmull-Rom spline inside and whatever the start and end ask at the ends). Many cross-sections
// along the way are built from those points; rails then move each cross-section so it touches every rail where it
// should: with one rail the section stretches towards it, with two it is moved, turned and scaled to touch both,
// with more the remaining misses are spread smoothly round the section. The engine lofts through all the sections.
import * as replicad from 'replicad';
import type { Node, V2, V3 } from '../shared/types';
import { samplePath, segAt } from '../shared/paths';
import type { Seg } from '../shared/sketch2d';
import { closestOn } from './meshround';
import { chainOf, normalOf, out, pairHoles, profileOf, type Profile } from './sweep';

type S = any;
/** How a loft leaves its first profile or arrives at its last. */
export interface End {
  kind: 'free' | 'out' | 'face';
  /** How strongly (1 = as far as the distance to the next profile). */
  w: number;
  /** For "out": tilt from straight out, degrees (outward positive). */
  ang: number;
  /** For "face": the part it carries on from, in the loft's own space. */
  body?: S;
}

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const unit = (a: V3) => {
  const l = len(a);
  return l > 1e-15 ? mul(a, 1 / l) : a;
};

/** A closed outline as runs of points: run r's last point is run r+1's first. */
type Ring = V3[][];

/** K points along one sketch piece, evenly by length. */
function piecePoints(s: Seg, K: number): V2[] {
  if (s.t === 'line' || s.t === 'arc') return Array.from({ length: K }, (_, i) => segAt(s, i / (K - 1)));
  const N = 200,
    u: number[] = [],
    L: number[] = [0];
  let prev = segAt(s, 0);
  u.push(0);
  for (let i = 1; i <= N; i++) {
    const q = segAt(s, i / N);
    L.push(L[i - 1] + Math.hypot(q[0] - prev[0], q[1] - prev[1]));
    u.push(i / N);
    prev = q;
  }
  const out: V2[] = [];
  for (let k = 0; k < K; k++) {
    const want = (L[N] * k) / (K - 1);
    let i = 1;
    while (i < N && L[i] < want) i++;
    const f = L[i] > L[i - 1] ? (want - L[i - 1]) / (L[i] - L[i - 1]) : 0;
    out.push(segAt(s, u[i - 1] + (u[i] - u[i - 1]) * f));
  }
  return out;
}
/** An outline sampled evenly all round, M points (not repeating the first). */
function evenAround(segs: Seg[], M: number): V2[] {
  const { pts } = samplePath({ segs, closed: true }, 0.02),
    L: number[] = [0];
  for (let i = 1; i < pts.length; i++)
    L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const out: V2[] = [],
    T = L[L.length - 1];
  let i = 1;
  for (let k = 0; k < M; k++) {
    const want = (T * k) / M;
    while (i < L.length - 1 && L[i] < want) i++;
    const f = L[i] > L[i - 1] ? (want - L[i - 1]) / (L[i] - L[i - 1]) : 0;
    out.push([pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f]);
  }
  return out;
}

/**
 * The outlines of every profile, matched: corner to corner where every outline has the same number of pieces,
 * otherwise sampled evenly round and split in quarters. Each is turned and, if need be, run the other way round to
 * line up best with the one before.
 */
function matchRings(outlines: { n: Node; segs: Seg[]; c: V3 }[]): Ring[] {
  const counts = outlines.map(o => o.segs.length),
    same = counts.every(c => c === counts[0]) && counts[0] <= 64;
  const size = (pts: V3[], c: V3) =>
    Math.sqrt(pts.reduce((a, p) => a + dot(sub(p, c), sub(p, c)), 0) / pts.length) || 1;
  const rings: Ring[] = [];
  outlines.forEach((o, j) => {
    let ring: Ring;
    if (same) {
      const K = Math.max(6, Math.min(32, Math.ceil(96 / counts[0])));
      ring = o.segs.map(s => piecePoints(s, K).map(p => out(o.n, p)));
    } else {
      const M = 96,
        flat = evenAround(o.segs, M).map(p => out(o.n, p));
      ring = [flat];
    }
    if (j > 0) {
      const prev = rings[j - 1],
        pc = outlines[j - 1].c,
        starts = (r: Ring) => (same ? r.map(run => run[0]) : r[0]),
        P = starts(prev),
        ps = size(P, pc);
      let best: Ring = ring,
        bs = Infinity;
      for (const rev of [false, true]) {
        const base: Ring = rev
          ? same
            ? ring.map(run => [...run].reverse()).reverse()
            : [[ring[0][0], ...ring[0].slice(1).reverse()]]
          : ring;
        const n = same ? base.length : base[0].length;
        for (let sh = 0; sh < n; sh++) {
          const cand: Ring = same
            ? base.map((_, i) => base[(i + sh) % n])
            : [base[0].map((_, i) => base[0][(i + sh) % n])];
          const Q = starts(cand),
            qs = size(Q, o.c);
          let sc = 0;
          for (let i = 0; i < P.length; i++) {
            const a = mul(sub(P[i], pc), 1 / ps),
              b = mul(sub(Q[i], o.c), 1 / qs);
            sc += dot(sub(a, b), sub(a, b));
          }
          if (sc < bs) [bs, best] = [sc, cand];
        }
      }
      ring = best;
    }
    rings.push(ring);
  });
  if (!same)
    // quarters, each run sharing its ends with the next
    return rings.map(r => {
      const f = r[0],
        q = f.length / 4;
      return [0, 1, 2, 3].map(k => {
        const run: V3[] = [];
        for (let i = k * q; i <= (k + 1) * q; i++) run.push(f[i % f.length]);
        return run;
      });
    });
  return rings;
}

/** A section's points, all runs in one list (the shared ends once). */
const flatOf = (r: Ring): V3[] => r.flatMap((run, i) => (i === r.length - 1 ? run.slice(0, -1) : run.slice(0, -1)));
/** Back from one list into runs of the given lengths. */
function ringFrom(flat: V3[], like: Ring): Ring {
  let at = 0;
  return like.map(run => {
    const o: V3[] = [];
    for (let k = 0; k < run.length; k++) o.push(flat[(at + k) % flat.length]);
    at += run.length - 1;
    return o;
  });
}

/** A rail: the sketch's line in the loft's space, as dense points with the distance along it. */
function railOf(n: Node) {
  const { pts } = samplePath(chainOf(n), 0.25),
    P = pts.map(p => out(n, p)),
    at = [0];
  for (let i = 1; i < P.length; i++) at.push(at[i - 1] + len(sub(P[i], P[i - 1])));
  const pointAt = (a: number): V3 => {
    a = Math.max(0, Math.min(at[at.length - 1], a));
    let i = 1;
    while (i < at.length - 1 && at[i] < a) i++;
    const f = at[i] > at[i - 1] ? (a - at[i - 1]) / (at[i] - at[i - 1]) : 0;
    return add(P[i - 1], mul(sub(P[i], P[i - 1]), f));
  };
  return { P, at, pointAt, name: n.name || 'Rail' };
}

/** Which way the surface leaves a part it carries on from, at each point of an outline lying on one of its faces. */
function carryOn(body: S, flat: V3[], normal: V3, centre: V3, what: string): V3[] {
  const bb = body.boundingBox.bounds as [V3, V3],
    big = len(sub(bb[1], bb[0])),
    m = body.mesh({ tolerance: big * 2e-4, angularTolerance: 0.05 }),
    P = Float64Array.from(m.vertices),
    T = Uint32Array.from(m.triangles),
    groups: { start: number; count: number }[] = m.faceGroups,
    tn: V3[] = [];
  for (let t = 0; t < T.length / 3; t++) {
    const a: V3 = [P[T[t * 3] * 3], P[T[t * 3] * 3 + 1], P[T[t * 3] * 3 + 2]],
      b: V3 = [P[T[t * 3 + 1] * 3], P[T[t * 3 + 1] * 3 + 1], P[T[t * 3 + 1] * 3 + 2]],
      c: V3 = [P[T[t * 3 + 2] * 3], P[T[t * 3 + 2] * 3 + 1], P[T[t * 3 + 2] * 3 + 2]];
    tn.push(unit(cross(sub(b, a), sub(c, a))));
  }
  const touch = big * 1e-3 + 1e-4;
  // the outline's own turning sense, so "outward" in its plane is known
  let area: V3 = [0, 0, 0];
  for (let i = 0; i < flat.length; i++)
    area = add(area, cross(sub(flat[i], centre), sub(flat[(i + 1) % flat.length], centre)));
  const sense = dot(area, normal) >= 0 ? 1 : -1;
  let onFace = 0;
  const dirs = flat.map((q, i) => {
    let n0: V3 | null = null;
    const sides: V3[] = [];
    for (const g of groups) {
      let bd = Infinity,
        bt = -1;
      for (let t = g.start / 3; t < (g.start + g.count) / 3; t++) {
        const c = closestOn(P, T, t, q),
          d = len(sub(c, q));
        if (d < bd) [bd, bt] = [d, t];
      }
      if (bd > touch) continue;
      const n = tn[bt];
      if (Math.abs(dot(n, normal)) > 0.98) n0 = n;
      else if (Math.abs(dot(n, normal)) < 0.9) sides.push(n);
    }
    if (!n0) return null;
    onFace++;
    if (sides.length) {
      // along the side the outline sits on the edge of: the face's outward direction, kept within that side
      let d: V3 = [0, 0, 0];
      for (const ns of sides) d = add(d, unit(sub(n0, mul(ns, dot(n0, ns)))));
      return unit(d);
    }
    // inside the face: leave flat along it, outwards, so the loft rises out of it with no crease
    const t = sub(flat[(i + 1) % flat.length], flat[(i - 1 + flat.length) % flat.length]);
    return unit(mul(cross(t, n0), sense * (dot(n0, normal) >= 0 ? 1 : -1)));
  });
  if (onFace < flat.length * 0.5)
    throw new Error(`The ${what} profile isn't on a face of that part, so the loft can't carry on smoothly from it.`);
  // points off the face (if a few are) take their neighbours' way
  return dirs.map((d, i) => {
    if (d) return d;
    for (let k = 1; k < flat.length; k++) {
      const a = dirs[(i + k) % flat.length] || dirs[(i - k + flat.length) % flat.length];
      if (a) return a;
    }
    return normal;
  });
}

/** A section as an engine wire: each run a straight edge if it is straight, otherwise a smooth curve through it. */
function wireFrom(r: Ring, size: number) {
  const edges = r.map(run => {
    const a = run[0],
      b = run[run.length - 1],
      d = sub(b, a),
      L = len(d),
      straight = L > 1e-12 && run.every(p => len(cross(sub(p, a), d)) / L < size * 1e-7);
    if (straight) return replicad.makeLine(a, b);
    return replicad.makeBSplineApproximation(run, {
      tolerance: size * 1e-6,
      degMin: 2,
      degMax: Math.min(8, run.length - 1),
    } as any);
  });
  return replicad.assembleWire(edges as any);
}

export interface GuideOptions {
  start: End;
  end: End;
  rails: Node[];
  /** Finish in a point here (loft space), after the last profile. */
  tip?: V3;
}

/** The loft through the given profiles with rails and end conditions. */
export function guidedLoft(ps: { n: Node; p: Profile }[], o: GuideOptions): S {
  if (ps.length < 2) throw new Error('Rails and end conditions need at least two profiles.');
  const centres = ps.map(x => out(x.n, x.p.c));
  const outer = matchRings(ps.map((x, j) => ({ n: x.n, segs: x.p.outer, c: centres[j] })));
  const holes = pairHoles(ps);
  const holeRings = holes
    ? holes[0].map((_, h) =>
        matchRings(ps.map((x, j) => ({ n: x.n, segs: x.p.holes[holes[j][h]], c: out(x.n, x.p.hc[holes[j][h]]) }))),
      )
    : [];
  const m = ps.length,
    flatO = outer.map(flatOf),
    M = flatO[0].length,
    size = Math.max(...flatO[0].map(p => len(sub(p, centres[0])))) * 2 || 1;
  // which way each profile faces: towards the next one
  const normals = ps.map((x, j) => {
    let n = normalOf(x.n);
    const toward = j < m - 1 ? sub(centres[j + 1], centres[j]) : sub(centres[j], centres[j - 1]);
    if (dot(n, toward) < 0) n = mul(n, -1);
    return n;
  });
  // the slopes at the ends, per point
  const endSlopes = (which: 'start' | 'end', flat: V3[]): V3[] | null => {
    const e = which === 'start' ? o.start : o.end,
      j = which === 'start' ? 0 : m - 1,
      L = len(sub(centres[which === 'start' ? 1 : m - 1], centres[which === 'start' ? 0 : m - 2])) * e.w;
    if (e.kind === 'free') return null;
    if (e.kind === 'out') {
      const a = (e.ang * Math.PI) / 180;
      return flat.map(q => {
        const radial = sub(q, centres[j]),
          inPlane = unit(sub(radial, mul(normals[j], dot(radial, normals[j])))),
          d = add(mul(normals[j], Math.cos(a)), mul(inPlane, Math.sin(a) * (which === 'start' ? 1 : -1)));
        return mul(d, L);
      });
    }
    if (!e.body) throw new Error(`Pick the part the loft ${which === 'start' ? 'starts' : 'ends'} on.`);
    // away from the part: at the start the loft leaves it, at the end it arrives into it
    const dirs = carryOn(e.body, flat, normals[j], centres[j], which === 'start' ? 'first' : 'last');
    return dirs.map(d => mul(d, which === 'start' ? L : -L));
  };
  const slopesFor = (flats: V3[][]) => {
    const s0 = endSlopes('start', flats[0]),
      s1 = endSlopes('end', flats[m - 1]);
    return flats.map((f, j) =>
      f.map((p, i) => {
        if (j === 0) return s0 ? s0[i] : sub(flats[1][i], p);
        if (j === m - 1) return s1 ? s1[i] : sub(p, flats[m - 2][i]);
        return mul(sub(flats[j + 1][i], flats[j - 1][i]), 0.5);
      }),
    );
  };
  const TO = slopesFor(flatO),
    flatH = holeRings.map(r => r.map(flatOf)),
    TH = flatH.map(f => slopesFor(f));

  // rails: where each touches each profile, along the rail and round the profile
  const rails = o.rails.map(railOf).map(rl => {
    const touches = flatO.map((f, j) => {
      let best = { d: Infinity, i: 0, a: 0 };
      f.forEach((q, i) => {
        for (let k = 1; k < rl.P.length; k++) {
          const a = rl.P[k - 1],
            b = rl.P[k],
            ab = sub(b, a),
            L2 = dot(ab, ab),
            t = L2 > 0 ? Math.max(0, Math.min(1, dot(sub(q, a), ab) / L2)) : 0,
            d = len(sub(q, add(a, mul(ab, t))));
          if (d < best.d) best = { d, i, a: rl.at[k - 1] + (rl.at[k] - rl.at[k - 1]) * t };
        }
      });
      if (best.d > Math.max(0.05, size * 0.01))
        throw new Error(
          `"${rl.name}" doesn't touch profile ${j + 1} (it passes ${best.d.toFixed(2)} mm away). A rail has to run through every profile.`,
        );
      return best;
    });
    return { ...rl, touches };
  });

  /** Moves a section (and its holes) so it touches every rail; returns the moved points. */
  const fitRails = (sec: V3[], holes: V3[][], j: number, s: number): { sec: V3[]; holes: V3[][] } => {
    if (!rails.length) return { sec, holes };
    const src: V3[] = [],
      dst: V3[] = [];
    for (const rl of rails) {
      const t0 = rl.touches[j],
        t1 = rl.touches[j + 1] ?? t0;
      let di = t1.i - t0.i;
      if (di > M / 2) di -= M;
      if (di < -M / 2) di += M;
      const i = ((Math.round(t0.i + di * s) % M) + M) % M;
      src.push(sec[i]);
      dst.push(rl.pointAt(t0.a + (t1.a - t0.a) * s));
    }
    let map: (x: V3) => V3;
    if (rails.length === 1) {
      // stretch towards the rail: the far side stays, the touching point moves all the way
      const c = sec.reduce((a, p) => add(a, mul(p, 1 / sec.length)), [0, 0, 0] as V3),
        ax = unit(sub(src[0], c)),
        far = Math.max(...sec.map(p => -dot(sub(p, c), ax))),
        reach = dot(sub(src[0], c), ax) + far,
        d = sub(dst[0], src[0]);
      map = x => add(x, mul(d, Math.max(0, Math.min(1, (dot(sub(x, c), ax) + far) / reach))));
    } else {
      // move, turn and scale so the first two rails are touched; then spread any misses at the others smoothly
      const u = sub(src[1], src[0]),
        v = sub(dst[1], dst[0]),
        k = len(v) / (len(u) || 1),
        a = unit(u),
        b = unit(v),
        axis = cross(a, b),
        sn = len(axis),
        cs = dot(a, b),
        turn = (x: V3): V3 => {
          if (sn < 1e-12) return cs > 0 ? x : mul(x, -1);
          const kx = mul(axis, 1 / sn),
            ang = Math.atan2(sn, cs);
          return add(
            add(mul(x, Math.cos(ang)), mul(cross(kx, x), Math.sin(ang))),
            mul(kx, dot(kx, x) * (1 - Math.cos(ang))),
          );
        },
        base = (x: V3) => add(dst[0], mul(turn(sub(x, src[0])), k));
      const miss = src.map((p, i) => sub(dst[i], base(p)));
      map = x => {
        const y = base(x);
        if (rails.length < 3) return y;
        let wsum = 0,
          corr: V3 = [0, 0, 0];
        for (let i = 0; i < src.length; i++) {
          const d = len(sub(x, src[i]));
          if (d < 1e-12) return add(y, miss[i]);
          const w = 1 / (d * d);
          wsum += w;
          corr = add(corr, mul(miss[i], w));
        }
        return add(y, mul(corr, 1 / wsum));
      };
    }
    return { sec: sec.map(map), holes: holes.map(h => h.map(map)) };
  };

  // the sections: several between each pair of profiles
  // closer together near the ends, where a set start or end bends the sides most
  const per = rails.length || o.start.kind !== 'free' || o.end.kind !== 'free' ? 16 : 10,
    spaced = (i: number) => (1 - Math.cos((Math.PI * i) / per)) / 2,
    hermite = (P0: V3, T0: V3, P1: V3, T1: V3, s: number): V3 => {
      const s2 = s * s,
        s3 = s2 * s;
      return add(
        add(mul(P0, 2 * s3 - 3 * s2 + 1), mul(T0, s3 - 2 * s2 + s)),
        add(mul(P1, -2 * s3 + 3 * s2), mul(T1, s3 - s2)),
      );
    };
  const outerWires: any[] = [],
    holeWires: any[][] = holeRings.map(() => []);
  for (let j = 0; j < m - 1; j++)
    for (let i = 0; i < per + (j === m - 2 ? 1 : 0); i++) {
      const s = spaced(i),
        sec = flatO[j].map((p, q) => hermite(p, TO[j][q], flatO[j + 1][q], TO[j + 1][q], s)),
        hs = flatH.map((f, h) => f[j].map((p, q) => hermite(p, TH[h][j][q], f[j + 1][q], TH[h][j + 1][q], s))),
        fit = s === 0 || (s === 1 && j === m - 2) ? { sec, holes: hs } : fitRails(sec, hs, j, s);
      outerWires.push(wireFrom(ringFrom(fit.sec, outer[0]), size));
      fit.holes.forEach((h, k) => holeWires[k].push(wireFrom(ringFrom(h, holeRings[k][0]), size)));
    }
  let solid: S;
  try {
    solid = replicad.loft(outerWires, { ruled: false, ...(o.tip ? { endPoint: o.tip } : {}) } as any);
  } catch {
    throw new Error("These profiles, rails and ends don't make a solid. Check the rails touch every profile.");
  }
  for (const hw of holeWires) solid = solid.cut(replicad.loft(hw, { ruled: false } as any));
  if (!(Math.abs(replicad.measureVolume(solid)) > 1e-9)) throw new Error('The loft came out empty.');
  return solid;
}
