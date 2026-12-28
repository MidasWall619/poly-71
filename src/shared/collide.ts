// Whether two parts pass into each other, from their meshes. Fast enough to run while a joint is dragged or played.
//
// The test: does any edge of one part's mesh cross a face of the other's, going clearly from one side to the other?
// Parts that only touch (a part resting flat on another, an edge lying on a face) don't count, because those edges
// start or end on the face rather than crossing it. Each mesh gets a bounding-box tree over its triangles, built
// once and kept, so only the few triangles near each edge are tested.
import type { V3 } from './types';
import { compose, invert, turn, type Pose } from './pose';

/** A triangle mesh in its part's own frame. */
export interface MeshData {
  pos: Float32Array;
  idx: Uint32Array;
}
/** A bounding-box tree over a mesh's triangles. */
interface Tree {
  /** Per node: min x, y, z, max x, y, z. */
  box: Float64Array;
  /** Per node: its two children (-1 for a leaf), and for leaves the range of triangles in `tris`. */
  left: Int32Array;
  right: Int32Array;
  start: Int32Array;
  count: Int32Array;
  tris: Uint32Array;
  /** Every edge of the mesh once, as pairs of vertex numbers. */
  edges: Uint32Array;
  /** Per triangle, which of its three edges are real edges of the shape (a fold), not a diagonal across a flat face. */
  hard: Uint8Array;
}
const trees = new WeakMap<Float32Array, Tree>();

function treeOf(m: MeshData): Tree {
  const hit = trees.get(m.pos);
  if (hit) return hit;
  const nt = m.idx.length / 3,
    tris = new Uint32Array(nt).map((_, i) => i),
    cen = new Float64Array(nt * 3),
    v = (i: number, k: number) => m.pos[m.idx[i] * 3 + k];
  for (let t = 0; t < nt; t++)
    for (let k = 0; k < 3; k++) cen[t * 3 + k] = (v(t * 3, k) + v(t * 3 + 1, k) + v(t * 3 + 2, k)) / 3;
  const box: number[] = [],
    left: number[] = [],
    right: number[] = [],
    start: number[] = [],
    count: number[] = [];
  const build = (s: number, n: number): number => {
    const id = left.length;
    left.push(-1);
    right.push(-1);
    start.push(s);
    count.push(n);
    const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let i = s; i < s + n; i++)
      for (let c = 0; c < 3; c++)
        for (let k = 0; k < 3; k++) {
          const x = v(tris[i] * 3 + c, k);
          if (x < b[k]) b[k] = x;
          if (x > b[k + 3]) b[k + 3] = x;
        }
    box.push(...b);
    if (n > 6) {
      const ax = [0, 1, 2].reduce((a, k) => (b[k + 3] - b[k] > b[a + 3] - b[a] ? k : a), 0),
        part = tris.subarray(s, s + n);
      part.sort((p, q) => cen[p * 3 + ax] - cen[q * 3 + ax]);
      const h = n >> 1,
        l = build(s, h),
        r = build(s + h, n - h);
      left[id] = l;
      right[id] = r;
    }
    return id;
  };
  if (nt) build(0, nt);
  const seen = new Map<number, number>(),
    edges: number[] = [],
    nv = m.pos.length / 3,
    hard = new Uint8Array(nt).fill(7),
    normal = (t: number): V3 => {
      const a = [v(t * 3, 0), v(t * 3, 1), v(t * 3, 2)],
        u = [v(t * 3 + 1, 0) - a[0], v(t * 3 + 1, 1) - a[1], v(t * 3 + 1, 2) - a[2]],
        w = [v(t * 3 + 2, 0) - a[0], v(t * 3 + 2, 1) - a[1], v(t * 3 + 2, 2) - a[2]],
        n: V3 = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]],
        l = Math.hypot(...n) || 1;
      return [n[0] / l, n[1] / l, n[2] / l];
    };
  for (let t = 0; t < nt; t++)
    for (let k = 0; k < 3; k++) {
      const a = m.idx[t * 3 + k],
        b = m.idx[t * 3 + ((k + 1) % 3)],
        lo = Math.min(a, b),
        hi = Math.max(a, b),
        key = lo * nv + hi,
        other = seen.get(key);
      if (other === undefined) {
        seen.set(key, t * 3 + k);
        edges.push(lo, hi);
      } else {
        // shared by two triangles lying flat together: a diagonal, not an edge of the shape
        const t2 = Math.floor(other / 3),
          n1 = normal(t),
          n2 = normal(t2);
        if (n1[0] * n2[0] + n1[1] * n2[1] + n1[2] * n2[2] > 0.9999) {
          hard[t] &= ~(1 << k);
          hard[t2] &= ~(1 << (other % 3));
        }
      }
    }
  const tree: Tree = {
    box: Float64Array.from(box),
    left: Int32Array.from(left),
    right: Int32Array.from(right),
    start: Int32Array.from(start),
    count: Int32Array.from(count),
    tris,
    edges: Uint32Array.from(edges),
    hard,
  };
  trees.set(m.pos, tree);
  return tree;
}

/** Whether some edge of mesh B (placed by `rel` in A's frame) crosses a face of mesh A by more than `eps`. */
function edgesCross(A: MeshData, ta: Tree, B: MeshData, tb: Tree, rel: Pose, eps: number): boolean {
  if (!ta.left.length) return false;
  const P = (i: number): V3 => {
    const p = turn(rel.q, [B.pos[i * 3], B.pos[i * 3 + 1], B.pos[i * 3 + 2]]);
    return [p[0] + rel.pos[0], p[1] + rel.pos[1], p[2] + rel.pos[2]];
  };
  const cache = new Map<number, V3>(),
    at = (i: number) => {
      let p = cache.get(i);
      if (!p) cache.set(i, (p = P(i)));
      return p;
    },
    av = (i: number, k: number) => A.pos[A.idx[i] * 3 + k],
    stack: number[] = [];
  for (let e = 0; e < tb.edges.length; e += 2) {
    const p = at(tb.edges[e]),
      q = at(tb.edges[e + 1]),
      lo = [Math.min(p[0], q[0]) - eps, Math.min(p[1], q[1]) - eps, Math.min(p[2], q[2]) - eps],
      hi = [Math.max(p[0], q[0]) + eps, Math.max(p[1], q[1]) + eps, Math.max(p[2], q[2]) + eps];
    stack.length = 0;
    stack.push(0);
    while (stack.length) {
      const n = stack.pop()!,
        b = n * 6;
      if (
        lo[0] > ta.box[b + 3] ||
        hi[0] < ta.box[b] ||
        lo[1] > ta.box[b + 4] ||
        hi[1] < ta.box[b + 1] ||
        lo[2] > ta.box[b + 5] ||
        hi[2] < ta.box[b + 2]
      )
        continue;
      if (ta.left[n] >= 0) {
        stack.push(ta.left[n], ta.right[n]);
        continue;
      }
      for (let i = ta.start[n]; i < ta.start[n] + ta.count[n]; i++) {
        const t = ta.tris[i] * 3,
          a: V3 = [av(t, 0), av(t, 1), av(t, 2)],
          b2: V3 = [av(t + 1, 0), av(t + 1, 1), av(t + 1, 2)],
          c: V3 = [av(t + 2, 0), av(t + 2, 1), av(t + 2, 2)];
        if (crosses(p, q, a, b2, c, eps, ta.hard[ta.tris[i]])) return true;
      }
    }
  }
  return false;
}
/**
 * Whether segment pq passes through triangle abc, from clearly one side to clearly the other, and clearly inside it:
 * passing within eps of one of the shape's real edges (`hard`, a bit per edge ab, bc, ca) is only touching.
 */
function crosses(p: V3, q: V3, a: V3, b: V3, c: V3, eps: number, hard: number): boolean {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
    v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]],
    n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]],
    ln = Math.hypot(n[0], n[1], n[2]);
  if (ln < 1e-12) return false;
  const dp = ((p[0] - a[0]) * n[0] + (p[1] - a[1]) * n[1] + (p[2] - a[2]) * n[2]) / ln,
    dq = ((q[0] - a[0]) * n[0] + (q[1] - a[1]) * n[1] + (q[2] - a[2]) * n[2]) / ln;
  if (!((dp > eps && dq < -eps) || (dp < -eps && dq > eps))) return false;
  const s = dp / (dp - dq),
    x = [p[0] + (q[0] - p[0]) * s - a[0], p[1] + (q[1] - p[1]) * s - a[1], p[2] + (q[2] - p[2]) * s - a[2]],
    uu = u[0] * u[0] + u[1] * u[1] + u[2] * u[2],
    vv = v[0] * v[0] + v[1] * v[1] + v[2] * v[2],
    uv = u[0] * v[0] + u[1] * v[1] + u[2] * v[2],
    xu = x[0] * u[0] + x[1] * u[1] + x[2] * u[2],
    xv = x[0] * v[0] + x[1] * v[1] + x[2] * v[2],
    den = uu * vv - uv * uv,
    bu = (vv * xu - uv * xv) / den,
    bv = (uu * xv - uv * xu) / den;
  if (!(bu >= -1e-9 && bv >= -1e-9 && bu + bv <= 1 + 1e-9)) return false;
  // distance from the crossing point to each real edge of the shape
  const px: V3 = [x[0] + a[0], x[1] + a[1], x[2] + a[2]],
    near = (s: V3, e: V3) => {
      const d = [e[0] - s[0], e[1] - s[1], e[2] - s[2]],
        w = [px[0] - s[0], px[1] - s[1], px[2] - s[2]],
        dd = d[0] * d[0] + d[1] * d[1] + d[2] * d[2] || 1,
        t = Math.max(0, Math.min(1, (w[0] * d[0] + w[1] * d[1] + w[2] * d[2]) / dd));
      return Math.hypot(w[0] - d[0] * t, w[1] - d[1] * t, w[2] - d[2] * t) < eps;
    };
  if ((hard & 1 && near(a, b)) || (hard & 2 && near(b, c)) || (hard & 4 && near(c, a))) return false;
  return true;
}

/** Whether point p is inside mesh A (counting how many faces a ray from it crosses). */
function inside(A: MeshData, ta: Tree, p: V3): boolean {
  if (!ta.left.length) return false;
  const d: V3 = [0.5773503, 0.5773491, 0.5773514],
    inv = [1 / d[0], 1 / d[1], 1 / d[2]],
    av = (i: number, k: number) => A.pos[A.idx[i] * 3 + k],
    stack = [0];
  let hits = 0;
  while (stack.length) {
    const n = stack.pop()!,
      b = n * 6;
    let t0 = 0,
      t1 = Infinity;
    for (let k = 0; k < 3; k++) {
      let a = (ta.box[b + k] - p[k]) * inv[k],
        c = (ta.box[b + 3 + k] - p[k]) * inv[k];
      if (a > c) [a, c] = [c, a];
      t0 = Math.max(t0, a);
      t1 = Math.min(t1, c);
    }
    if (t0 > t1) continue;
    if (ta.left[n] >= 0) {
      stack.push(ta.left[n], ta.right[n]);
      continue;
    }
    for (let i = ta.start[n]; i < ta.start[n] + ta.count[n]; i++) {
      const t = ta.tris[i] * 3,
        e1 = [av(t + 1, 0) - av(t, 0), av(t + 1, 1) - av(t, 1), av(t + 1, 2) - av(t, 2)],
        e2 = [av(t + 2, 0) - av(t, 0), av(t + 2, 1) - av(t, 1), av(t + 2, 2) - av(t, 2)],
        h = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]],
        det = e1[0] * h[0] + e1[1] * h[1] + e1[2] * h[2];
      if (Math.abs(det) < 1e-14) continue;
      const f = 1 / det,
        sv = [p[0] - av(t, 0), p[1] - av(t, 1), p[2] - av(t, 2)],
        u = f * (sv[0] * h[0] + sv[1] * h[1] + sv[2] * h[2]);
      if (u < 0 || u > 1) continue;
      const qv = [sv[1] * e1[2] - sv[2] * e1[1], sv[2] * e1[0] - sv[0] * e1[2], sv[0] * e1[1] - sv[1] * e1[0]],
        w = f * (d[0] * qv[0] + d[1] * qv[1] + d[2] * qv[2]);
      if (w < 0 || u + w > 1) continue;
      if (f * (e2[0] * qv[0] + e2[1] * qv[1] + e2[2] * qv[2]) > 0) hits++;
    }
  }
  return hits % 2 === 1;
}
/**
 * Whether some of mesh B (placed by `rel` in A's frame) is inside A: up to 256 points just inside B's faces are
 * tried. Catches overlaps whose edges all line up with the other part's edges (two boxes of the same size, one sunk
 * into the other), which the edge test sees only as touching.
 */
function someInside(A: MeshData, ta: Tree, B: MeshData, rel: Pose, eps: number): boolean {
  const nt = B.idx.length / 3,
    step = Math.max(1, Math.floor(nt / 256)),
    bv = (i: number, k: number) => B.pos[B.idx[i] * 3 + k];
  for (let t = 0; t < nt; t += step) {
    const a = [bv(t * 3, 0), bv(t * 3, 1), bv(t * 3, 2)],
      u = [bv(t * 3 + 1, 0) - a[0], bv(t * 3 + 1, 1) - a[1], bv(t * 3 + 1, 2) - a[2]],
      w = [bv(t * 3 + 2, 0) - a[0], bv(t * 3 + 2, 1) - a[1], bv(t * 3 + 2, 2) - a[2]],
      n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]],
      l = Math.hypot(n[0], n[1], n[2]);
    if (l < 1e-12) continue;
    // the face's middle, moved a little in from the surface (faces point outwards)
    const c: V3 = [0, 1, 2].map(k => a[k] + (u[k] + w[k]) / 3 - (n[k] / l) * eps * 4) as V3,
      r = turn(rel.q, c),
      p: V3 = [r[0] + rel.pos[0], r[1] + rel.pos[1], r[2] + rel.pos[2]];
    if (inside(A, ta, p)) return true;
  }
  return false;
}

/** Whether two placed meshes pass into each other (by more than eps, in mm). Resting against each other doesn't count. */
export function penetrates(A: MeshData, poseA: Pose, B: MeshData, poseB: Pose, eps = 1e-3): boolean {
  const ta = treeOf(A),
    tb = treeOf(B),
    bInA = compose(invert(poseA), poseB),
    aInB = invert(bInA);
  return (
    edgesCross(A, ta, B, tb, bInA, eps) ||
    edgesCross(B, tb, A, ta, aInB, eps) ||
    someInside(A, ta, B, bInA, eps) ||
    someInside(B, tb, A, aInB, eps)
  );
}
