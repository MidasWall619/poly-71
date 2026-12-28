// From outlines to a solid: the object is the part of space that lands inside its outline in every photo (its
// "visual hull"). For any point, each photo says how far inside or outside the outline it lands (pixels, turned to
// millimetres at that distance from the camera); the point's value is the smallest of those. The surface is where
// that value is 0, found to a fraction of a cell by marching tetrahedra on a grid, only near the surface (worked
// out coarse first), so a fine grid stays quick. The surface comes out closed (watertight), ready to print.
import { project, type Camera } from './camera';
import { rodrigues } from './linalg';
import type { Mask } from './silhouette';

/** Exact squared distance transform in one dimension (Felzenszwalb & Huttenlocher). */
function dt1(f: Float64Array, n: number, d: Float64Array, v: Int32Array, z: Float64Array) {
  let k = 0;
  v[0] = 0;
  z[0] = -Infinity;
  z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) {
      k--;
      s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    d[q] = (q - v[k]) ** 2 + f[v[k]];
  }
}
/** Distance (pixels) from every pixel to the nearest pixel where `to` is true. */
function distanceTo(w: number, h: number, to: (i: number) => boolean): Float32Array {
  const INF = 1e20,
    g = new Float64Array(w * h),
    n = Math.max(w, h),
    f = new Float64Array(n),
    d = new Float64Array(n),
    v = new Int32Array(n),
    z = new Float64Array(n + 1);
  for (let i = 0; i < w * h; i++) g[i] = to(i) ? 0 : INF;
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = g[y * w + x];
    dt1(f, h, d, v, z);
    for (let y = 0; y < h; y++) g[y * w + x] = d[y];
  }
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) f[x] = g[y * w + x];
    dt1(f, w, d, v, z);
    for (let x = 0; x < w; x++) out[y * w + x] = Math.sqrt(d[x]);
  }
  return out;
}
/**
 * How far inside (+) or outside (−) the outline each pixel is, in pixels, measured to the outline's edge (half a
 * pixel from the pixel centres either side). "Can't tell" pixels count as inside, so they never cut anything away.
 */
export function signedDistance(mk: Mask): Float32Array {
  const { w, h, m } = mk,
    toOut = distanceTo(w, h, i => m[i] === 0),
    toIn = distanceTo(w, h, i => m[i] !== 0),
    s = new Float32Array(w * h);
  for (let i = 0; i < s.length; i++) s[i] = m[i] !== 0 ? toOut[i] - 0.5 : -(toIn[i] - 0.5);
  return s;
}

export interface Box {
  min: [number, number, number];
  max: [number, number, number];
}
/** A closed triangle mesh: positions (mm) and triangles (three corner numbers each, counter-clockwise outside). */
export interface Mesh {
  pos: Float32Array;
  tri: Uint32Array;
}

/**
 * What the photos say about a point: the smallest inside-distance, in mm. Photos where the point lands on a "can't
 * tell" spot (a marker) or outside the frame say nothing; a point that fewer than two photos actually see as the
 * object, or that fewer than a third of them have in view at all, is left out. So the printed markers (every photo
 * sees them as "can't tell") and space right by a camera (out of everyone else's view) never become part of it.
 */
export function hullValue(
  views: { cam: ReturnType<typeof prep>; sd: Float32Array; m: Uint8Array; w: number; h: number }[],
  floor: number | null,
) {
  const need = Math.max(3, Math.ceil(views.length * 0.3));
  return (x: number, y: number, z: number) => {
    let best = floor === null ? Infinity : z - floor, // nothing below the mat
      sure = 0,
      inFrame = 0;
    for (const v of views) {
      const c = v.cam,
        X = c.R[0] * x + c.R[1] * y + c.R[2] * z + c.t[0],
        Y = c.R[3] * x + c.R[4] * y + c.R[5] * z + c.t[1],
        Z = c.R[6] * x + c.R[7] * y + c.R[8] * z + c.t[2];
      if (Z <= 1e-6) continue;
      const a = X / Z,
        b = Y / Z,
        r2 = a * a + b * b,
        dd = 1 + c.k1 * r2 + c.k2 * r2 * r2,
        u = c.f * a * dd + c.cx,
        vv = c.f * b * dd + c.cy;
      if (u < 0 || vv < 0 || u > v.w - 1 || vv > v.h - 1) continue; // outside this photo: it can't say
      inFrame++;
      const near = v.m[Math.round(vv) * v.w + Math.round(u)];
      if (near === 2) continue; // on a marker: this photo can't say
      const i = Math.floor(u),
        j = Math.floor(vv),
        fx = u - i,
        fy = vv - j,
        o = j * v.w + i,
        i1 = i + 1 < v.w ? 1 : 0,
        j1 = j + 1 < v.h ? v.w : 0,
        s =
          (v.sd[o] * (1 - fx) + v.sd[o + i1] * fx) * (1 - fy) + (v.sd[o + j1] * (1 - fx) + v.sd[o + j1 + i1] * fx) * fy,
        mm = (s * Z) / c.f;
      if (mm < best) best = mm;
      if (near === 1) sure++;
    }
    // too few photos had it in view to say (out near a camera, say): left out
    return sure < 2 || inFrame < need ? Math.min(best, -0.5) : best;
  };
}
export const prep = (c: Camera) => ({ ...c, R: rodrigues(c.r) });

// the six tetrahedra of a cube, all sharing the diagonal from corner 0 to corner 6, so neighbouring cubes agree
const CORNER = [
  [0, 0, 0],
  [1, 0, 0],
  [1, 1, 0],
  [0, 1, 0],
  [0, 0, 1],
  [1, 0, 1],
  [1, 1, 1],
  [0, 1, 1],
];
const TETS = [
  [0, 5, 1, 6],
  [0, 1, 2, 6],
  [0, 2, 3, 6],
  [0, 3, 7, 6],
  [0, 7, 4, 6],
  [0, 4, 5, 6],
];

/**
 * The surface where value(x, y, z) = 0 inside the box, with cells about `cell` mm across. Positive is inside.
 * onProgress gets 0 to 1.
 */
export function surface(
  value0: (x: number, y: number, z: number) => number,
  box: Box,
  cell: number,
  onProgress?: (f: number) => void,
): Mesh {
  const n = [0, 1, 2].map(i => Math.max(2, Math.ceil((box.max[i] - box.min[i]) / cell))),
    F = Math.max(1, Math.min(8, Math.round(Math.max(...n) / 48))), // fine cells per coarse cell
    nc = n.map(k => Math.ceil(k / F)),
    N = nc.map(k => k * F), // fine cells, a whole number of coarse ones
    step = [0, 1, 2].map(i => (box.max[i] - box.min[i]) / N[i]),
    at = (i: number, j: number, k: number): [number, number, number] => [
      box.min[0] + i * step[0],
      box.min[1] + j * step[1],
      box.min[2] + k * step[2],
    ];
  // the box's own walls count as outside, so whatever reaches them is closed off there
  const value = (i: number, j: number, k: number) => {
    const v = value0(...at(i, j, k));
    return i === 0 || j === 0 || k === 0 || i === N[0] || j === N[1] || k === N[2] ? Math.min(v, -1e-6) : v;
  };
  // coarse values at the coarse corners
  const C = [nc[0] + 1, nc[1] + 1, nc[2] + 1],
    coarse = new Float32Array(C[0] * C[1] * C[2]);
  for (let k = 0; k < C[2]; k++)
    for (let j = 0; j < C[1]; j++)
      for (let i = 0; i < C[0]; i++) coarse[(k * C[1] + j) * C[0] + i] = value(i * F, j * F, k * F);
  const diag = Math.hypot(step[0] * F, step[1] * F, step[2] * F);
  // a coarse cell can hold surface if its corners differ in sign, or any is near enough to 0
  const active: number[] = [];
  for (let k = 0; k < nc[2]; k++)
    for (let j = 0; j < nc[1]; j++)
      for (let i = 0; i < nc[0]; i++) {
        let pos = false,
          neg = false,
          near = false;
        for (const c of CORNER) {
          const v = coarse[((k + c[2]) * C[1] + j + c[1]) * C[0] + i + c[0]];
          if (v > 0) pos = true;
          else neg = true;
          if (Math.abs(v) < 2 * diag) near = true;
        }
        if ((pos && neg) || near) active.push((k * nc[1] + j) * nc[0] + i);
      }
  const verts: number[] = [],
    tris: number[] = [],
    edgeVert = new Map<number, number>(),
    NX = N[0] + 1,
    NY = N[1] + 1,
    // every edge of the tetrahedra joins two corners a fixed step apart: one of these seven
    steps = [1, NX, NX * NY, NX + 1, NX * NY + 1, NX * NY + NX, NX * NY + NX + 1];
  const vertexOn = (a: number, b: number, va: number, vb: number, pa: number[], pb: number[]) => {
    const lo = Math.min(a, b),
      key = lo * 8 + steps.indexOf(Math.abs(b - a)); // a fine edge, the same from either cube
    const hit = edgeVert.get(key);
    if (hit !== undefined) return hit;
    const t = va / (va - vb),
      id = verts.length / 3;
    verts.push(pa[0] + (pb[0] - pa[0]) * t, pa[1] + (pb[1] - pa[1]) * t, pa[2] + (pb[2] - pa[2]) * t);
    edgeVert.set(key, id);
    return id;
  };
  const block = new Float32Array((F + 1) ** 3),
    queued = new Uint8Array(nc[0] * nc[1] * nc[2]),
    queue = active.slice();
  for (const c of active) queued[c] = 1;
  let done = 0;
  while (queue.length) {
    const cIdx = queue.pop()!;
    if (onProgress && done++ % 64 === 0) onProgress(Math.min(0.99, done / (done + queue.length)));
    const ci = cIdx % nc[0],
      cj = Math.floor(cIdx / nc[0]) % nc[1],
      ck = Math.floor(cIdx / (nc[0] * nc[1])),
      B = F + 1;
    for (let k = 0; k <= F; k++)
      for (let j = 0; j <= F; j++)
        for (let i = 0; i <= F; i++) block[(k * B + j) * B + i] = value(ci * F + i, cj * F + j, ck * F + k);
    for (let k = 0; k < F; k++)
      for (let j = 0; j < F; j++)
        for (let i = 0; i < F; i++) {
          const gi = ci * F + i,
            gj = cj * F + j,
            gk = ck * F + k,
            vals = CORNER.map(c => block[((k + c[2]) * B + j + c[1]) * B + i + c[0]]);
          if (vals.every(v => v > 0) || vals.every(v => v <= 0)) continue;
          const ids = CORNER.map(c => ((gk + c[2]) * NY + gj + c[1]) * NX + gi + c[0]),
            P = CORNER.map(c => at(gi + c[0], gj + c[1], gk + c[2]));
          for (const T of TETS)
            tet(
              T.map(q => ids[q]),
              T.map(q => vals[q]),
              T.map(q => P[q]),
              vertexOn,
              tris,
            );
        }
    // the coarse look can miss surface that a fine one finds; anything inside on a side of this block means the
    // block next to it must be looked at too, so the surface is never left open at a block's side
    const face = (axis: number, side: number) => {
      for (let a = 0; a <= F; a++)
        for (let b = 0; b <= F; b++) {
          const q = [0, 0, 0];
          q[axis] = side * F;
          q[(axis + 1) % 3] = a;
          q[(axis + 2) % 3] = b;
          if (block[(q[2] * B + q[1]) * B + q[0]] > 0) return true;
        }
      return false;
    };
    const cc = [ci, cj, ck];
    for (let axis = 0; axis < 3; axis++)
      for (const side of [0, 1]) {
        const nb = cc.slice();
        nb[axis] += side ? 1 : -1;
        if (nb[axis] < 0 || nb[axis] >= nc[axis]) continue;
        const nIdx = (nb[2] * nc[1] + nb[1]) * nc[0] + nb[0];
        if (!queued[nIdx] && face(axis, side)) {
          queued[nIdx] = 1;
          queue.push(nIdx);
        }
      }
  }
  onProgress?.(1);
  return { pos: Float32Array.from(verts), tri: Uint32Array.from(tris) };
}
/**
 * The surface through one tetrahedron (inside where the value is positive), facing outwards. Which way a triangle
 * faces is decided from the middles of the edges it sits on, never from the vertices themselves, so a triangle
 * squashed flat (a vertex right on a corner) still faces the right way and the mesh stays closed.
 */
function tet(
  id: number[],
  v: number[],
  p: number[][],
  vertexOn: (a: number, b: number, va: number, vb: number, pa: number[], pb: number[]) => number,
  out: number[],
) {
  const inside = v.map(x => x > 0),
    n = inside.filter(Boolean).length;
  if (n === 0 || n === 4) return;
  const mid = (a: number, b: number) => [(p[a][0] + p[b][0]) / 2, (p[a][1] + p[b][1]) / 2, (p[a][2] + p[b][2]) / 2];
  const tri = (e: [number, number][], inPt: number[]) => {
    const [A, B, C] = e.map(([a, b]) => mid(a, b)),
      u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]],
      w = [C[0] - A[0], C[1] - A[1], C[2] - A[2]],
      nr = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]],
      flip = nr[0] * (inPt[0] - A[0]) + nr[1] * (inPt[1] - A[1]) + nr[2] * (inPt[2] - A[2]) > 0,
      ids = e.map(([a, b]) => vertexOn(id[a], id[b], v[a], v[b], p[a], p[b]));
    if (flip) out.push(ids[0], ids[2], ids[1]);
    else out.push(ids[0], ids[1], ids[2]);
  };
  if (n === 1 || n === 3) {
    const lone = inside.indexOf(n === 1),
      o = [0, 1, 2, 3].filter(i => i !== lone),
      inPt = n === 1 ? p[lone] : centroid(o.map(i => p[i]));
    tri(
      [
        [lone, o[0]],
        [lone, o[1]],
        [lone, o[2]],
      ],
      inPt,
    );
    return;
  }
  const ins = [0, 1, 2, 3].filter(i => inside[i]),
    outs = [0, 1, 2, 3].filter(i => !inside[i]),
    inPt = centroid(ins.map(i => p[i]));
  // the four edges from the inside pair to the outside pair make a four-sided piece: two triangles
  const q: [number, number][] = [
    [ins[0], outs[0]],
    [ins[0], outs[1]],
    [ins[1], outs[1]],
    [ins[1], outs[0]],
  ];
  tri([q[0], q[1], q[2]], inPt);
  tri([q[0], q[2], q[3]], inPt);
}
const centroid = (l: number[][]) => [0, 1, 2].map(k => l.reduce((s, q) => s + q[k], 0) / l.length);

/**
 * The visual hull of the photos' outlines as a closed mesh. cell is the grid size in mm (smaller: finer, slower).
 * floor: the mat's height (nothing below it), or null.
 */
export function carve(
  views: { cam: Camera; mask: Mask }[],
  box: Box,
  cell: number,
  floor: number | null,
  onProgress?: (f: number) => void,
  /** More to say about each point (photo depth, say): the solid keeps only what both call inside. */
  also?: (x: number, y: number, z: number) => number,
): Mesh {
  const vs = views.map(v => ({ cam: prep(v.cam), sd: signedDistance(v.mask), m: v.mask.m, w: v.mask.w, h: v.mask.h })),
    hv = hullValue(vs, floor);
  return surface(also ? (x, y, z) => Math.min(hv(x, y, z), also(x, y, z)) : hv, box, cell, onProgress);
}
/** The volume a closed mesh holds (mm³), by adding up the signed volumes of tetrahedra from the origin. */
export function volume(m: Mesh): number {
  let v = 0;
  for (let t = 0; t < m.tri.length; t += 3) {
    const a = m.tri[t] * 3,
      b = m.tri[t + 1] * 3,
      c = m.tri[t + 2] * 3,
      p = m.pos;
    v +=
      p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) -
      p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) +
      p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
  }
  return v / 6;
}
/** True if every edge of the mesh is shared by exactly two triangles, running opposite ways (closed and consistent). */
export function watertight(m: Mesh): boolean {
  const e = new Map<number, number>();
  const n = m.pos.length / 3;
  for (let t = 0; t < m.tri.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = m.tri[t + k],
        b = m.tri[t + ((k + 1) % 3)];
      e.set(a * n + b, (e.get(a * n + b) ?? 0) + 1);
    }
  for (const [key, c] of e) {
    const a = Math.floor(key / n),
      b = key % n;
    if (c !== 1 || e.get(b * n + a) !== 1) return false;
  }
  return true;
}
/**
 * Smooths the grid's faint stair-steps without shrinking the shape (Taubin's λ|μ smoothing): each vertex moves
 * towards the middle of its neighbours, then back out a little more.
 */
export function smooth(m: Mesh, rounds = 6) {
  const n = m.pos.length / 3,
    nb: number[][] = Array.from({ length: n }, () => []);
  for (let t = 0; t < m.tri.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = m.tri[t + k],
        b = m.tri[t + ((k + 1) % 3)];
      if (!nb[a].includes(b)) nb[a].push(b);
      if (!nb[b].includes(a)) nb[b].push(a);
    }
  const step = (lam: number) => {
    const next = m.pos.slice();
    for (let i = 0; i < n; i++) {
      const l = nb[i];
      if (!l.length) continue;
      for (let k = 0; k < 3; k++) {
        let s = 0;
        for (const j of l) s += m.pos[j * 3 + k];
        next[i * 3 + k] = m.pos[i * 3 + k] + lam * (s / l.length - m.pos[i * 3 + k]);
      }
    }
    m.pos.set(next);
  };
  for (let r = 0; r < rounds; r++) {
    step(0.5);
    step(-0.53);
  }
}
/** The mesh as a binary STL file. */
export function stl(m: Mesh, name = 'FurForm scan'): ArrayBuffer {
  const nt = m.tri.length / 3,
    buf = new ArrayBuffer(84 + nt * 50),
    dv = new DataView(buf);
  const head = new TextEncoder().encode(name.slice(0, 79));
  new Uint8Array(buf, 0, 80).set(head);
  dv.setUint32(80, nt, true);
  let o = 84;
  for (let t = 0; t < m.tri.length; t += 3) {
    const P = [0, 1, 2].map(k => [m.pos[m.tri[t + k] * 3], m.pos[m.tri[t + k] * 3 + 1], m.pos[m.tri[t + k] * 3 + 2]]),
      u = [P[1][0] - P[0][0], P[1][1] - P[0][1], P[1][2] - P[0][2]],
      w = [P[2][0] - P[0][0], P[2][1] - P[0][1], P[2][2] - P[0][2]],
      nr = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]],
      L = Math.hypot(nr[0], nr[1], nr[2]) || 1;
    for (const x of nr) {
      dv.setFloat32(o, x / L, true);
      o += 4;
    }
    for (const p of P)
      for (const x of p) {
        dv.setFloat32(o, x, true);
        o += 4;
      }
    dv.setUint16(o, 0, true);
    o += 2;
  }
  return buf;
}
