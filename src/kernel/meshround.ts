// Rounding the edges of a mesh (an imported STL or OBJ, or a photo scan) the way a rolling ball would.
//
// A convex edge rounded with radius r is what is left where a ball of radius r, rolled around inside the part, can
// reach (the part "opened" by the ball); a concave edge is filled to where a ball rolled around outside can reach
// (the part "closed"). The balls' centres are the surface pushed in (or out) by r, kept only where the ball fits:
// nowhere nearer the surface than r. A point of the surface that no ball touches is moved onto the nearest ball.
// So a sharp 90° edge becomes a quarter circle of radius r exactly, a corner where three edges meet becomes part of
// a sphere, and flat or gently curved surface is left where it is.
//
// The triangles near the chosen edges are first split small enough (a sixth of r, or as fine as asked) for the curve
// to show. Everything else keeps its triangles exactly.

export type V3 = [number, number, number];
export interface TriMesh {
  pos: Float64Array | Float32Array;
  tri: Uint32Array;
}
/** One sharp edge of a mesh: its two corners, how sharp (degrees between the faces' normals) and which way. */
export interface Sharp {
  a: number;
  b: number;
  angle: number;
  convex: boolean;
}

const sub = (p: ArrayLike<number>, i: number, q: ArrayLike<number>, j: number): V3 => [
  p[i * 3] - q[j * 3],
  p[i * 3 + 1] - q[j * 3 + 1],
  p[i * 3 + 2] - q[j * 3 + 2],
];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: V3): V3 => {
  const n = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / n, a[1] / n, a[2] / n];
};
const at = (p: ArrayLike<number>, i: number): V3 => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];

/** Each triangle's unit normal (counter-clockwise seen from outside). */
export function faceNormals(m: TriMesh): Float64Array {
  const n = new Float64Array(m.tri.length);
  for (let t = 0; t < m.tri.length; t += 3) {
    const [a, b, c] = [m.tri[t], m.tri[t + 1], m.tri[t + 2]],
      f = norm(cross(sub(m.pos, b, m.pos, a), sub(m.pos, c, m.pos, a)));
    n[t] = f[0];
    n[t + 1] = f[1];
    n[t + 2] = f[2];
  }
  return n;
}

/** Map from an edge (smaller corner, larger corner) to the triangles on each side. */
function edgeMap(tri: Uint32Array, nv: number) {
  const m = new Map<number, number[]>();
  for (let t = 0; t < tri.length / 3; t++)
    for (let e = 0; e < 3; e++) {
      const a = tri[t * 3 + e],
        b = tri[t * 3 + ((e + 1) % 3)],
        k = Math.min(a, b) * nv + Math.max(a, b),
        l = m.get(k);
      if (l) l.push(t);
      else m.set(k, [t]);
    }
  return m;
}

/** The edges where the surface bends by more than minAngle degrees, each marked convex (outward) or concave. */
export function sharpEdges(m: TriMesh, minAngle = 30): Sharp[] {
  const nv = m.pos.length / 3,
    fn = faceNormals(m),
    out: Sharp[] = [],
    cosMin = Math.cos((minAngle * Math.PI) / 180);
  for (const [k, ts] of edgeMap(m.tri, nv)) {
    if (ts.length !== 2) continue;
    const [t1, t2] = ts,
      n1: V3 = [fn[t1 * 3], fn[t1 * 3 + 1], fn[t1 * 3 + 2]],
      n2: V3 = [fn[t2 * 3], fn[t2 * 3 + 1], fn[t2 * 3 + 2]],
      c = dot(n1, n2);
    if (c > cosMin) continue;
    const a = Math.floor(k / nv),
      b = k - a * nv;
    // the far corner of the second triangle lies behind the first's face on a convex edge
    let far = -1;
    for (let e = 0; e < 3; e++) {
      const v = m.tri[t2 * 3 + e];
      if (v !== a && v !== b) far = v;
    }
    const convex = dot(n1, sub(m.pos, far, m.pos, a)) < 0;
    out.push({ a, b, angle: (Math.acos(Math.max(-1, Math.min(1, c))) * 180) / Math.PI, convex });
  }
  return out;
}

/**
 * Sharp edges joined into runs: a run carries on through a corner where exactly two sharp edges meet and they turn by
 * less than 60°, so a cylinder's rim is one run and a box has one run per side.
 */
export function sharpRuns(m: TriMesh, sharp: Sharp[]): number[][] {
  const at2 = new Map<number, number[]>();
  sharp.forEach((s, i) => {
    for (const v of [s.a, s.b]) {
      const l = at2.get(v);
      if (l) l.push(i);
      else at2.set(v, [i]);
    }
  });
  const used = new Uint8Array(sharp.length),
    runs: number[][] = [];
  const dir = (i: number, from: number): V3 => {
    const s = sharp[i],
      to = s.a === from ? s.b : s.a;
    return norm(sub(m.pos, to, m.pos, from));
  };
  const next = (i: number, v: number): number => {
    const l = at2.get(v)!;
    if (l.length !== 2) return -1;
    const j = l[0] === i ? l[1] : l[0];
    if (used[j] || sharp[j].convex !== sharp[i].convex) return -1;
    const s = sharp[i],
      from = s.a === v ? s.b : s.a,
      d1 = norm(sub(m.pos, v, m.pos, from)),
      d2 = dir(j, v);
    return dot(d1, d2) > 0.5 ? j : -1;
  };
  for (let i = 0; i < sharp.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const run = [i];
    for (const end of [sharp[i].b, sharp[i].a]) {
      let cur = i,
        v = end;
      for (;;) {
        const j = next(cur, v);
        if (j < 0) break;
        used[j] = 1;
        if (end === sharp[i].b) run.push(j);
        else run.unshift(j);
        v = sharp[j].a === v ? sharp[j].b : sharp[j].a;
        cur = j;
      }
    }
    runs.push(run);
  }
  return runs;
}

// ---------- nearest point on the surface ----------
interface Node {
  lo: V3;
  hi: V3;
  l: number;
  r: number;
  s: number;
  n: number;
}
/** A box tree over the triangles, for "how far is the nearest surface" questions. */
export class Closest {
  private nodes: Node[] = [];
  private order: Uint32Array;
  constructor(private m: TriMesh) {
    const T = m.tri.length / 3,
      cen = new Float64Array(T * 3);
    this.order = new Uint32Array(T);
    for (let t = 0; t < T; t++) {
      this.order[t] = t;
      for (let k = 0; k < 3; k++)
        cen[t * 3 + k] =
          (m.pos[m.tri[t * 3] * 3 + k] + m.pos[m.tri[t * 3 + 1] * 3 + k] + m.pos[m.tri[t * 3 + 2] * 3 + k]) / 3;
    }
    const build = (s: number, n: number): number => {
      const lo: V3 = [Infinity, Infinity, Infinity],
        hi: V3 = [-Infinity, -Infinity, -Infinity];
      for (let i = s; i < s + n; i++) {
        const t = this.order[i];
        for (let c = 0; c < 3; c++) {
          const v = m.tri[t * 3 + c];
          for (let k = 0; k < 3; k++) {
            lo[k] = Math.min(lo[k], m.pos[v * 3 + k]);
            hi[k] = Math.max(hi[k], m.pos[v * 3 + k]);
          }
        }
      }
      const id = this.nodes.length;
      this.nodes.push({ lo, hi, l: -1, r: -1, s, n });
      if (n > 4) {
        const ax = [0, 1, 2].reduce((a, k) => (hi[k] - lo[k] > hi[a] - lo[a] ? k : a), 0),
          part = this.order.subarray(s, s + n),
          sorted = Array.from(part).sort((x, y) => cen[x * 3 + ax] - cen[y * 3 + ax]);
        part.set(sorted);
        const h = n >> 1;
        this.nodes[id].l = build(s, h);
        this.nodes[id].r = build(s + h, n - h);
      }
      return id;
    };
    if (T) build(0, T);
  }
  /** Distance from p to the nearest point of the surface (searching no further than `limit`). */
  distance(p: V3, limit = Infinity, skip?: (t: number) => boolean): number {
    let best = limit * limit;
    const stack = [0];
    while (stack.length) {
      const nd = this.nodes[stack.pop()!];
      if (!nd) continue;
      let d2 = 0;
      for (let k = 0; k < 3; k++) {
        const e = p[k] < nd.lo[k] ? nd.lo[k] - p[k] : p[k] > nd.hi[k] ? p[k] - nd.hi[k] : 0;
        d2 += e * e;
      }
      if (d2 >= best) continue;
      if (nd.l < 0) {
        for (let i = nd.s; i < nd.s + nd.n; i++) {
          if (skip && skip(this.order[i])) continue;
          const q = closestOn(this.m.pos, this.m.tri, this.order[i], p),
            e = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2 + (q[2] - p[2]) ** 2;
          if (e < best) best = e;
        }
      } else stack.push(nd.l, nd.r);
    }
    return Math.sqrt(best);
  }
}

/** The nearest point to p on triangle t (Ericson, Real-Time Collision Detection 5.1.5). */
export function closestOn(P: ArrayLike<number>, T: ArrayLike<number>, t: number, p: V3): V3 {
  {
    const a = at(P, T[t * 3]),
      b = at(P, T[t * 3 + 1]),
      c = at(P, T[t * 3 + 2]),
      ab: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      ac: V3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]],
      ap: V3 = [p[0] - a[0], p[1] - a[1], p[2] - a[2]],
      d1 = dot(ab, ap),
      d2 = dot(ac, ap);
    if (d1 <= 0 && d2 <= 0) return a;
    const bp: V3 = [p[0] - b[0], p[1] - b[1], p[2] - b[2]],
      d3 = dot(ab, bp),
      d4 = dot(ac, bp);
    if (d3 >= 0 && d4 <= d3) return b;
    const vc = d1 * d4 - d3 * d2;
    if (vc <= 0 && d1 >= 0 && d3 <= 0) {
      const v = d1 / (d1 - d3);
      return [a[0] + ab[0] * v, a[1] + ab[1] * v, a[2] + ab[2] * v];
    }
    const cp: V3 = [p[0] - c[0], p[1] - c[1], p[2] - c[2]],
      d5 = dot(ab, cp),
      d6 = dot(ac, cp);
    if (d6 >= 0 && d5 <= d6) return c;
    const vb = d5 * d2 - d1 * d6;
    if (vb <= 0 && d2 >= 0 && d6 <= 0) {
      const w = d2 / (d2 - d6);
      return [a[0] + ac[0] * w, a[1] + ac[1] * w, a[2] + ac[2] * w];
    }
    const va = d3 * d6 - d5 * d4;
    if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
      const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
      return [b[0] + (c[0] - b[0]) * w, b[1] + (c[1] - b[1]) * w, b[2] + (c[2] - b[2]) * w];
    }
    const den = 1 / (va + vb + vc),
      v = vb * den,
      w = vc * den;
    return [a[0] + ab[0] * v + ac[0] * w, a[1] + ab[1] * v + ac[1] * w, a[2] + ab[2] * v + ac[2] * w];
  }
}

/** One number for a grid cell (each index within ±65535). */
const cellKey = (x: number, y: number, z: number) => x + 65536 + (y + 65536) * 131072 + (z + 65536) * 17179869184;

/** Points (with the face normal each came from), and a k-d tree over them for nearest and "within" questions. */
class Buckets {
  readonly pts: number[] = [];
  /** The face normal each point came from. */
  readonly nor: number[] = [];
  private idx: Int32Array | null = null;
  private seen = new Set<string>();
  /** q: points closer than this count as the same. */
  constructor(private q = 1e-6) {}
  add(p: V3, n: V3) {
    const k = `${Math.round(p[0] / this.q)},${Math.round(p[1] / this.q)},${Math.round(p[2] / this.q)},${Math.round(n[0] * 1e4)},${Math.round(n[1] * 1e4)},${Math.round(n[2] * 1e4)}`;
    if (this.seen.has(k)) return;
    this.seen.add(k);
    this.pts.push(p[0], p[1], p[2]);
    this.nor.push(n[0], n[1], n[2]);
    this.idx = null;
  }
  private build() {
    const n = this.pts.length / 3,
      idx = new Int32Array(n),
      P = this.pts;
    for (let i = 0; i < n; i++) idx[i] = i;
    const sel = (lo: number, hi: number, k: number, ax: number) => {
      // quickselect: idx[k] ends up the k-th along the axis
      while (hi - lo > 1) {
        const pv = P[idx[(lo + hi) >> 1] * 3 + ax];
        let i = lo,
          j = hi - 1;
        while (i <= j) {
          while (P[idx[i] * 3 + ax] < pv) i++;
          while (P[idx[j] * 3 + ax] > pv) j--;
          if (i <= j) {
            const t = idx[i];
            idx[i] = idx[j];
            idx[j] = t;
            i++;
            j--;
          }
        }
        if (k <= j) hi = j + 1;
        else if (k >= i) lo = i;
        else return;
      }
    };
    const rec = (lo: number, hi: number, depth: number) => {
      if (hi - lo <= 1) return;
      const mid = (lo + hi) >> 1;
      sel(lo, hi, mid, depth % 3);
      rec(lo, mid, depth + 1);
      rec(mid + 1, hi, depth + 1);
    };
    rec(0, n, 0);
    this.idx = idx;
  }
  /** Every point within `limit` of p. */
  within(p: V3, limit: number): number[] {
    if (!this.idx) this.build();
    const out: number[] = [],
      P = this.pts,
      idx = this.idx!,
      L2 = limit * limit;
    const rec = (lo: number, hi: number, depth: number) => {
      if (hi <= lo) return;
      const mid = (lo + hi) >> 1,
        i = idx[mid],
        ax = depth % 3,
        d = p[ax] - P[i * 3 + ax];
      if ((P[i * 3] - p[0]) ** 2 + (P[i * 3 + 1] - p[1]) ** 2 + (P[i * 3 + 2] - p[2]) ** 2 <= L2) out.push(i);
      if (d <= limit) rec(lo, mid, depth + 1);
      if (d >= -limit) rec(mid + 1, hi, depth + 1);
    };
    rec(0, idx.length, 0);
    return out;
  }
  /** The nearest point within `limit`, or -1. */
  nearest(p: V3, limit: number): { i: number; d: number } {
    if (!this.idx) this.build();
    const P = this.pts,
      idx = this.idx!;
    let bi = -1,
      b2 = limit * limit;
    const rec = (lo: number, hi: number, depth: number) => {
      if (hi <= lo) return;
      const mid = (lo + hi) >> 1,
        i = idx[mid],
        ax = depth % 3,
        d = p[ax] - P[i * 3 + ax],
        e = (P[i * 3] - p[0]) ** 2 + (P[i * 3 + 1] - p[1]) ** 2 + (P[i * 3 + 2] - p[2]) ** 2;
      if (e < b2) [b2, bi] = [e, i];
      const [first, fl, fh, second, sl, sh] = d < 0 ? [0, lo, mid, 1, mid + 1, hi] : [1, mid + 1, hi, 0, lo, mid];
      void first;
      void second;
      rec(fl, fh, depth + 1);
      if (d * d < b2) rec(sl, sh, depth + 1);
    };
    rec(0, idx.length, 0);
    return { i: bi, d: Math.sqrt(b2) };
  }
}

/** The nearest point of segment a–b to p. */
function closestOnSeg(p: V3, a: V3, b: V3): V3 {
  const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
    L = dot(d, d),
    t = L > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1] + (p[2] - a[2]) * d[2]) / L)) : 0;
  return [a[0] + d[0] * t, a[1] + d[1] * t, a[2] + d[2] * t];
}
/** Distance from p to segment a–b. */
function segDist(p: V3, a: V3, b: V3) {
  const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
    L = dot(d, d),
    t = L > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1] + (p[2] - a[2]) * d[2]) / L)) : 0;
  return Math.hypot(p[0] - a[0] - d[0] * t, p[1] - a[1] - d[1] * t, p[2] - a[2] - d[2] * t);
}

export interface RoundOptions {
  /** The radius, mm. */
  r: number;
  /** Which sharp edges: their positions are matched to the mesh's sharp edges (each picked point's nearest run). */
  edges: Sharp[];
  /** Triangle size along the curve, mm (default r / 6). */
  fine?: number;
  /** At most this many triangles (default 3 million). */
  most?: number;
  /**
   * Round everywhere instead of at picked edges: every convex (or concave) feature tighter than r, sharp or not.
   * For smooth meshes such as photo scans.
   */
  everywhere?: 'convex' | 'concave';
}

/**
 * Rounds the given sharp edges of a closed mesh with radius r. Returns the new mesh; triangles away from the edges
 * are kept exactly. Throws with a reason if the radius doesn't fit.
 */
export function roundEdges(m0: TriMesh, o: RoundOptions): TriMesh & { moved: number } {
  const r = o.r;
  if (!(r > 0)) throw new Error('The radius must be more than zero.');
  if (!o.edges.length && !o.everywhere) throw new Error('Pick the sharp edges to round.');
  const h = o.fine ?? r / 6,
    most = o.most ?? 3e6,
    P0 = m0.pos;
  // how far along each face a rounded edge reaches: r / tan(half the angle between the faces)
  const segs = o.edges.map(s => {
    const inner = Math.PI - (s.angle * Math.PI) / 180,
      reach = Math.min(8 * r, r / Math.tan(Math.max(inner, 0.05) / 2));
    return { a: at(P0, s.a), b: at(P0, s.b), convex: s.convex, reach, run: 0 };
  });
  // Runs of picked edges, and their open ends: where a run stops and no other picked edge carries on. There the
  // rounding runs straight out through the end face, as a cylinder would, rather than turning the corner: so the
  // balls for that run may poke out through faces across the run near its open ends.
  const runs = sharpRuns(m0, o.edges),
    runOf = new Int32Array(o.edges.length);
  runs.forEach((run, ri) => run.forEach(i => (runOf[i] = ri)));
  const deg = new Map<number, number>();
  for (const s of o.edges) for (const v of [s.a, s.b]) deg.set(v, (deg.get(v) ?? 0) + 1);
  const openEnds: { run: number; p: V3; d: V3 }[] = [];
  runs.forEach((run, ri) => {
    const first = o.edges[run[0]],
      last = o.edges[run[run.length - 1]];
    for (const [s, v] of [
      [
        first,
        run.length > 1 ? (o.edges[run[1]].a === first.a || o.edges[run[1]].b === first.a ? first.b : first.a) : first.a,
      ],
      [
        last,
        run.length > 1
          ? o.edges[run[run.length - 2]].a === last.a || o.edges[run[run.length - 2]].b === last.a
            ? last.b
            : last.a
          : last.b,
      ],
    ] as [Sharp, number][]) {
      if ((deg.get(v) ?? 0) !== 1) continue;
      openEnds.push({ run: ri, p: at(P0, v), d: norm(sub(P0, s.b, P0, s.a)) });
    }
  });
  segs.forEach((s, i) => (s.run = runOf[i]));
  if (o.everywhere) segs.push({ a: [0, 0, 0], b: [0, 0, 0], convex: o.everywhere === 'convex', reach: 3 * r, run: -1 });
  const maxReach = Math.max(...segs.map(s => s.reach)) * 1.15 + h;
  // segments in buckets so "is this near a picked edge" is quick
  const segCell = maxReach,
    segMap = new Map<number, number[]>();
  if (!o.everywhere)
    segs.forEach((s, i) => {
      const lo = [0, 1, 2].map(k => Math.floor(Math.min(s.a[k], s.b[k]) / segCell)),
        hi = [0, 1, 2].map(k => Math.floor(Math.max(s.a[k], s.b[k]) / segCell));
      for (let x = lo[0]; x <= hi[0]; x++)
        for (let y = lo[1]; y <= hi[1]; y++)
          for (let z = lo[2]; z <= hi[2]; z++) {
            const k = cellKey(x, y, z),
              l = segMap.get(k);
            if (l) l.push(i);
            else segMap.set(k, [i]);
          }
    });
  /** The picked edge nearest p (within its reach), and how near. */
  const nearestSeg = (p: V3): { i: number; d: number } => {
    if (o.everywhere) return { i: 0, d: 0 };
    const c = [0, 1, 2].map(k => Math.floor(p[k] / segCell));
    let bi = -1,
      bd = Infinity;
    for (let x = -1; x <= 1; x++)
      for (let y = -1; y <= 1; y++)
        for (let z = -1; z <= 1; z++) {
          const l = segMap.get(cellKey(c[0] + x, c[1] + y, c[2] + z));
          if (!l) continue;
          for (const i of l) {
            const d = segDist(p, segs[i].a, segs[i].b);
            if (d < bd && d <= segs[i].reach * 1.15 + h) [bd, bi] = [d, i];
          }
        }
    return { i: bi, d: bd };
  };

  // ---- 1. split the triangles near the picked edges small enough ----
  let pos: number[] = Array.from(P0),
    tri = Array.from(m0.tri);
  const near: number[] = [];
  for (let v = 0; v < pos.length / 3; v++) near.push(nearestSeg(at(pos, v)).i >= 0 ? 1 : 0);
  for (let pass = 0; pass < 24; pass++) {
    const nv = pos.length / 3,
      mids = new Map<number, number>();
    for (let t = 0; t < tri.length; t += 3) {
      if (!near[tri[t]] && !near[tri[t + 1]] && !near[tri[t + 2]]) continue;
      for (let e = 0; e < 3; e++) {
        const a = tri[t + e],
          b = tri[t + ((e + 1) % 3)],
          k = Math.min(a, b) * nv * 4 + Math.max(a, b);
        if (mids.has(k)) continue;
        const L = Math.hypot(pos[a * 3] - pos[b * 3], pos[a * 3 + 1] - pos[b * 3 + 1], pos[a * 3 + 2] - pos[b * 3 + 2]);
        if (L > h) {
          const id = pos.length / 3,
            q: V3 = [
              (pos[a * 3] + pos[b * 3]) / 2,
              (pos[a * 3 + 1] + pos[b * 3 + 1]) / 2,
              (pos[a * 3 + 2] + pos[b * 3 + 2]) / 2,
            ];
          pos.push(...q);
          near.push(nearestSeg(q).i >= 0 ? 1 : 0);
          mids.set(k, id);
        }
      }
    }
    if (!mids.size) break;
    const mid = (a: number, b: number) => mids.get(Math.min(a, b) * nv * 4 + Math.max(a, b)) ?? -1,
      out: number[] = [];
    for (let t = 0; t < tri.length; t += 3) {
      const v = [tri[t], tri[t + 1], tri[t + 2]],
        m = [mid(v[0], v[1]), mid(v[1], v[2]), mid(v[2], v[0])],
        n = m.filter(x => x >= 0).length;
      if (n === 0) out.push(...v);
      else if (n === 3) out.push(v[0], m[0], m[2], m[0], v[1], m[1], m[2], m[1], v[2], m[0], m[1], m[2]);
      else if (n === 1) {
        const e = m.findIndex(x => x >= 0),
          a = v[e],
          b = v[(e + 1) % 3],
          c = v[(e + 2) % 3];
        out.push(a, m[e], c, m[e], b, c);
      } else {
        // two edges split: the corner between them gets a triangle of its own, the rest is a four-sided piece cut
        // along its shorter diagonal
        const e = m.findIndex(x => x < 0), // the unsplit edge v[e]–v[e+1]
          a = v[e],
          b = v[(e + 1) % 3],
          c = v[(e + 2) % 3],
          mbc = m[(e + 1) % 3],
          mca = m[(e + 2) % 3];
        out.push(mbc, c, mca);
        const d1 = Math.hypot(...sub(pos, a, pos, mbc)),
          d2 = Math.hypot(...sub(pos, b, pos, mca));
        if (d1 < d2) out.push(a, b, mbc, a, mbc, mca);
        else out.push(a, b, mca, b, mbc, mca);
      }
    }
    tri = out;
    if (tri.length / 3 > most)
      throw new Error(
        `Rounding that finely needs more than ${(most / 1e6).toFixed(0)} million triangles. Use a bigger radius or fewer edges.`,
      );
  }

  // ---- 2. the balls' centres: the surface near the edges pushed in (convex) or out (concave) by r ----
  const M: TriMesh = { pos: Float64Array.from(pos), tri: Uint32Array.from(tri) },
    fn = faceNormals(M),
    fn0 = faceNormals(m0),
    surf = new Closest(m0),
    inner = new Buckets(r * 1e-6),
    outer = new Buckets(r * 1e-6),
    tol = r * 1e-4 + 1e-7,
    // corners a ball already touches (their own face's ball fits): they stay
    touched = new Uint8Array(pos.length / 3);
  // faces a run's balls may poke through: across the run, near one of its open ends
  const skippable = new Map<number, number[]>();
  if (openEnds.length) {
    const T0 = m0.tri.length / 3;
    for (let t = 0; t < T0; t++) {
      const n: V3 = [fn0[t * 3], fn0[t * 3 + 1], fn0[t * 3 + 2]];
      for (const e of openEnds) {
        if (Math.abs(dot(n, e.d)) < 0.7) continue;
        const q = closestOn(P0, m0.tri, t, e.p);
        if (Math.hypot(q[0] - e.p[0], q[1] - e.p[1], q[2] - e.p[2]) < maxReach + 2 * r) {
          const l = skippable.get(t);
          if (l) l.push(e.run);
          else skippable.set(t, [e.run]);
        }
      }
    }
  }
  const valid = (c: V3, run: number) =>
    surf.distance(c, r, skippable.size ? t => !!skippable.get(t)?.includes(run) : undefined) >= r - tol;
  const runCentres = new Map<number, { inner: Buckets; outer: Buckets }>(),
    bucketsFor = (run: number) => {
      let b = runCentres.get(run);
      if (!b) runCentres.set(run, (b = { inner: new Buckets(r * 1e-6), outer: new Buckets(r * 1e-6) }));
      return b;
    };
  const endRuns = new Set(openEnds.map(e => e.run));
  for (let t = 0; t < tri.length; t += 3) {
    const vs = [tri[t], tri[t + 1], tri[t + 2]];
    if (!vs.some(v => near[v])) continue;
    const n: V3 = [fn[t], fn[t + 1], fn[t + 2]],
      pts: V3[] = vs.map(v => at(pos, v));
    pts.push([0, 1, 2].map(k => (pts[0][k] + pts[1][k] + pts[2][k]) / 3) as V3);
    for (let e = 0; e < 3; e++) pts.push([0, 1, 2].map(k => (pts[e][k] + pts[(e + 1) % 3][k]) / 2) as V3);
    for (let pi = 0; pi < pts.length; pi++) {
      const p = pts[pi],
        ns = nearestSeg(p);
      if (ns.i < 0) continue;
      const sg = segs[ns.i],
        c: V3 = sg.convex
          ? [p[0] - r * n[0], p[1] - r * n[1], p[2] - r * n[2]]
          : [p[0] + r * n[0], p[1] + r * n[1], p[2] + r * n[2]];
      // a run with open ends keeps centres of its own (they may poke out through the end faces); the rest share
      const run = endRuns.has(sg.run) ? sg.run : -1,
        bk = run >= 0 ? (sg.convex ? bucketsFor(run).inner : bucketsFor(run).outer) : sg.convex ? inner : outer,
        centre = (q: V3): V3 =>
          sg.convex
            ? [q[0] - r * n[0], q[1] - r * n[1], q[2] - r * n[2]]
            : [q[0] + r * n[0], q[1] + r * n[1], q[2] + r * n[2]];
      if (!valid(c, run)) continue;
      bk.add(c, n);
      if (pi < 3) touched[vs[pi]] = 1;
      // The centres stop short of the edge where the ball would stick out of the other face: that line (the ball's
      // path, a crease in the centres) decides the curve, so find it exactly. Slide towards the edge across this face
      // until the ball no longer fits.
      if (o.everywhere || ns.d > sg.reach * 1.2 + h) continue;
      const q = closestOnSeg(p, sg.a, sg.b),
        w: V3 = [q[0] - p[0], q[1] - p[1], q[2] - p[2]],
        wn = dot(w, n);
      w[0] -= wn * n[0];
      w[1] -= wn * n[1];
      w[2] -= wn * n[2];
      const Lw = Math.hypot(w[0], w[1], w[2]);
      if (Lw < 1e-9) continue;
      const step = (t: number): V3 => [p[0] + (w[0] * t) / Lw, p[1] + (w[1] * t) / Lw, p[2] + (w[2] * t) / Lw];
      if (valid(centre(step(Lw)), run)) continue;
      let lo = 0,
        hi = Lw;
      for (let it = 0; it < 30 && hi - lo > r * 1e-7; it++) {
        const mid = (lo + hi) / 2;
        if (valid(centre(step(mid)), run)) lo = mid;
        else hi = mid;
      }
      bk.add(centre(step(lo)), n);
    }
  }

  // ---- 3. move each corner near a picked edge onto the nearest ball, unless one already touches it ----
  let moved = 0;
  const target: number[] = new Array(pos.length).fill(NaN);
  for (let v = 0; v < pos.length / 3; v++) {
    if (!near[v] || touched[v]) continue;
    const p = at(pos, v),
      ns = nearestSeg(p);
    if (ns.i < 0) continue;
    const s = segs[ns.i],
      own = endRuns.has(s.run) ? runCentres.get(s.run) : undefined,
      bk = own ? (s.convex ? own.inner : own.outer) : s.convex ? inner : outer,
      f = bk.nearest(p, s.reach + 2 * r);
    if (f.i < 0)
      throw new Error(
        `A ${+r.toFixed(3)} mm radius doesn't fit here: the part is thinner than that near this edge. Use a smaller radius.`,
      );
    if (f.d <= r + tol) continue;
    // The centres are samples of a surface (the part pushed in by r) whose flat pieces meet in creases and corners.
    // Near p it is a few flat pieces: take the planes the nearby centres lie on and find the nearest point of the
    // region they bound, which hits a crease or a corner exactly.
    let c: V3 = [bk.pts[f.i * 3], bk.pts[f.i * 3 + 1], bk.pts[f.i * 3 + 2]],
      d = f.d;
    const exact = nearestOnPlanes(p, bk, bk.within(p, f.d + h), s.convex ? 1 : -1, r * 1e-6);
    if (exact) {
      const de = Math.hypot(p[0] - exact[0], p[1] - exact[1], p[2] - exact[2]);
      if (de <= f.d + 1e-9 && de > r * 0.5) [c, d] = [exact, de];
    }
    if (d <= r + tol) continue;
    const k = r / d;
    for (let q = 0; q < 3; q++) target[v * 3 + q] = c[q] + (p[q] - c[q]) * k;
    moved++;
  }
  for (let i = 0; i < pos.length; i++) if (!Number.isNaN(target[i])) pos[i] = target[i];
  return { pos: Float64Array.from(pos), tri: Uint32Array.from(tri), moved };
}

/**
 * The nearest point to p of the region bounded by the planes that centres `idx` lie on (each plane facing out along
 * its face normal times sg). Null when the centres don't lie on a few planes (curved there), or nothing fits.
 */
function nearestOnPlanes(p: V3, bk: Buckets, idx: number[], sg: number, eps: number): V3 | null {
  const planes: { n: V3; b: number }[] = [];
  for (const i of idx) {
    const n: V3 = [bk.nor[i * 3] * sg, bk.nor[i * 3 + 1] * sg, bk.nor[i * 3 + 2] * sg],
      b = n[0] * bk.pts[i * 3] + n[1] * bk.pts[i * 3 + 1] + n[2] * bk.pts[i * 3 + 2];
    if (!planes.some(q => dot(q.n, n) > 1 - 1e-9 && Math.abs(q.b - b) < eps * 100)) planes.push({ n, b });
    if (planes.length > 6) return null;
  }
  if (!planes.length) return null;
  const feasible = (x: V3) => planes.every(q => dot(q.n, x) <= q.b + eps * 1000);
  let best: V3 | null = null,
    bd = Infinity;
  const consider = (x: V3 | null) => {
    if (!x || !feasible(x)) return;
    const d = Math.hypot(x[0] - p[0], x[1] - p[1], x[2] - p[2]);
    if (d < bd) [bd, best] = [d, x];
  };
  const onPlane = (q: { n: V3; b: number }, x: V3): V3 => {
    const e = dot(q.n, x) - q.b;
    return [x[0] - e * q.n[0], x[1] - e * q.n[1], x[2] - e * q.n[2]];
  };
  consider(p);
  for (const q of planes) consider(onPlane(q, p));
  for (let i = 0; i < planes.length; i++)
    for (let j = i + 1; j < planes.length; j++) {
      // nearest point to p on the line where two planes meet
      const A = planes[i],
        B = planes[j],
        u = cross(A.n, B.n),
        uu = dot(u, u);
      if (uu < 1e-12) continue;
      // a point on both planes: x0 = (b_A (n_B × u) + b_B (u × n_A)) / |u|²
      const t1 = cross(B.n, u),
        t2 = cross(u, A.n),
        x0: V3 = [0, 1, 2].map(k => (A.b * t1[k] + B.b * t2[k]) / uu) as V3,
        s = (dot(p, u) - dot(x0, u)) / uu;
      consider([x0[0] + u[0] * s, x0[1] + u[1] * s, x0[2] + u[2] * s]);
      for (let k = j + 1; k < planes.length; k++) {
        const C = planes[k],
          det3 = dot(A.n, cross(B.n, C.n));
        if (Math.abs(det3) < 1e-9) continue;
        const a = cross(B.n, C.n),
          b = cross(C.n, A.n),
          c = cross(A.n, B.n);
        consider([0, 1, 2].map(m => (A.b * a[m] + B.b * b[m] + C.b * c[m]) / det3) as V3);
      }
    }
  return best;
}

/** Rounds every feature of a mesh tighter than r, outward corners and inward ones (a ball rolled inside, then out). */
export function roundAll(m: TriMesh, r: number, fine?: number): TriMesh & { moved: number } {
  const a = roundEdges(m, { r, edges: [], everywhere: 'convex', fine }),
    b = roundEdges(a, { r, edges: [], everywhere: 'concave', fine });
  return { ...b, moved: a.moved + b.moved };
}

/** Volume of a closed mesh (divergence theorem). */
export function meshVolume(m: TriMesh): number {
  let v = 0;
  for (let t = 0; t < m.tri.length; t += 3) {
    const a = at(m.pos, m.tri[t]),
      b = at(m.pos, m.tri[t + 1]),
      c = at(m.pos, m.tri[t + 2]);
    v += dot(a, cross(b, c));
  }
  return v / 6;
}
