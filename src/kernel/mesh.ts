// The dense-mesh side of the kernel. Imported STL and OBJ files keep every triangle, and can still be moved,
// scaled, cut, joined, sliced and repeated, with exact parts and each other, through Manifold.
// Anything containing a mesh (or a real screw thread) is worked out here; everything else stays exact in build.ts.
import * as replicad from 'replicad';
import { ready as loadManifold } from './merge';
import { solid, keyOf, place, exactSolids } from './build';
import { isLines } from '../shared/paths';
import { threadBody, isThread, tapTool } from './threads';
import { adapterThread } from './camparts';
import { suitBody, isSuit } from './suit';
import { scaleAllOf } from './shapes';
import type { Built, Node, Step, V3 } from '../shared/types';
import { APP } from '../shared/name';
import { roundAll, roundEdges, sharpEdges, sharpRuns, type Sharp, type TriMesh } from './meshround';

let manifold: any = null;
/** Loads the Manifold mesh engine (once). Pass the wasm bytes to skip fetching them. */
export const manifoldReady = async (wasm?: ArrayBuffer) => {
  manifold = await loadManifold(wasm);
  return manifold;
};
// ---------- files in ----------
export interface Soup {
  v: Float32Array;
  t: Uint32Array;
}
/** Give identical corners one number. Works on raw bits with an open hash table, so millions are quick. */
export function weld(p: Float32Array): Soup {
  const n = p.length / 3,
    bits = new Int32Array(p.buffer, p.byteOffset, p.length);
  for (let i = 0; i < p.length; i++) if (p[i] === 0) p[i] = 0;
  let size = 1 << 4;
  while (size < n * 1.6) size <<= 1;
  const mask = size - 1,
    table = new Int32Array(size).fill(-1),
    t = new Uint32Array(n),
    v = new Float32Array(p.length);
  let c = 0;
  for (let i = 0; i < n; i++) {
    const a = bits[i * 3],
      b = bits[i * 3 + 1],
      d = bits[i * 3 + 2];
    let h = Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(d, 83492791);
    h = (h ^ (h >>> 15)) & mask;
    for (;;) {
      const k = table[h];
      if (k < 0) {
        table[h] = c;
        v[c * 3] = p[i * 3];
        v[c * 3 + 1] = p[i * 3 + 1];
        v[c * 3 + 2] = p[i * 3 + 2];
        t[i] = c++;
        break;
      }
      if (v[k * 3] === p[i * 3] && v[k * 3 + 1] === p[i * 3 + 1] && v[k * 3 + 2] === p[i * 3 + 2]) {
        t[i] = k;
        break;
      }
      h = (h + 1) & mask;
    }
  }
  const o = new Uint32Array(t.length);
  let m = 0;
  for (let i = 0; i < t.length; i += 3)
    if (t[i] !== t[i + 1] && t[i + 1] !== t[i + 2] && t[i] !== t[i + 2]) {
      o[m++] = t[i];
      o[m++] = t[i + 1];
      o[m++] = t[i + 2];
    }
  return { v: v.slice(0, c * 3), t: o.slice(0, m) };
}
/** Reads a binary or text STL file into loose triangles. */
export function parseSTL(buf: ArrayBuffer): Soup {
  const d = new DataView(buf),
    n = buf.byteLength >= 84 ? d.getUint32(80, true) : 0;
  if (n && buf.byteLength >= 84 + n * 50) {
    const p = new Float32Array(n * 9);
    let o = 84 + 12;
    for (let i = 0; i < n; i++, o += 50) for (let k = 0; k < 9; k++) p[i * 9 + k] = d.getFloat32(o + k * 4, true);
    return weld(p);
  }
  const b = new Uint8Array(buf),
    nums = new Nums(b),
    p: number[] = [];
  for (let i = 0; i + 6 < b.length; i++)
    if ((b[i] | 32) === 118 && (b[i + 1] | 32) === 101 && (b[i + 2] | 32) === 114 && (b[i + 5] | 32) === 120) {
      nums.i = i + 6;
      p.push(nums.next(), nums.next(), nums.next());
      i = nums.i - 1;
    }
  if (p.length < 36 || p.length % 9) throw new Error('That STL file is damaged or empty.');
  return weld(Float32Array.from(p));
}
/** Reads numbers straight from bytes: a hundred-megabyte OBJ as one string would choke a browser. */
class Nums {
  i = 0;
  constructor(private b: Uint8Array) {}
  next(): number {
    const b = this.b;
    while (b[this.i] === 32 || b[this.i] === 9) this.i++;
    let s = 1,
      v = 0,
      f = 0,
      k = 1,
      c = b[this.i];
    if (c === 45) {
      s = -1;
      c = b[++this.i];
    } else if (c === 43) c = b[++this.i];
    while (c >= 48 && c <= 57) {
      v = v * 10 + c - 48;
      c = b[++this.i];
    }
    if (c === 46) {
      c = b[++this.i];
      while (c >= 48 && c <= 57) {
        f = f * 10 + c - 48;
        k *= 10;
        c = b[++this.i];
      }
    }
    let r = v + f / k;
    if ((c | 32) === 101) {
      c = b[++this.i];
      let es = 1,
        e = 0;
      if (c === 45) {
        es = -1;
        c = b[++this.i];
      } else if (c === 43) c = b[++this.i];
      while (c >= 48 && c <= 57) {
        e = e * 10 + c - 48;
        c = b[++this.i];
      }
      r *= 10 ** (es * e);
    }
    return s * r;
  }
}
class Grow<T extends Float32Array | Uint32Array> {
  n = 0;
  constructor(public a: T) {}
  push(v: number) {
    if (this.n === this.a.length) {
      const b = new (this.a.constructor as any)(this.a.length * 2);
      b.set(this.a);
      this.a = b;
    }
    this.a[this.n++] = v;
  }
}
/** Reads an OBJ file's triangles (faces with more corners are split). */
export function parseOBJ(buf: ArrayBuffer): Soup {
  const b = new Uint8Array(buf),
    N = new Nums(b),
    v = new Grow(new Float32Array(1 << 16)),
    p = new Grow(new Float32Array(1 << 16)),
    E = b.length,
    ring: number[] = [];
  let i = 0;
  while (i < E) {
    while (i < E && (b[i] === 32 || b[i] === 9 || b[i] === 10 || b[i] === 13)) i++;
    const c = b[i],
      s = b[i + 1] === 32 || b[i + 1] === 9;
    if (c === 118 && s) {
      N.i = i + 1;
      v.push(N.next());
      v.push(N.next());
      v.push(N.next());
      i = N.i;
    } else if (c === 102 && s) {
      ring.length = 0;
      let j = i + 1;
      for (;;) {
        while (b[j] === 32 || b[j] === 9) j++;
        if (b[j] === 92) {
          while (j < E && b[j] !== 10) j++;
          j++;
          continue;
        }
        if (!(b[j] === 45 || (b[j] >= 48 && b[j] <= 57))) break;
        N.i = j;
        const k = N.next();
        ring.push(k < 0 ? v.n / 3 + k : k - 1);
        j = N.i;
        while (j < E && b[j] > 32) j++;
      }
      i = j;
      for (let q = 1; q + 1 < ring.length; q++)
        for (const k of [ring[0], ring[q], ring[q + 1]]) {
          if (!(k >= 0 && k * 3 < v.n))
            throw new Error('That OBJ file points at corners it never lists, so it may be cut short.');
          p.push(v.a[k * 3]);
          p.push(v.a[k * 3 + 1]);
          p.push(v.a[k * 3 + 2]);
        }
    }
    while (i < E && b[i] !== 10) i++;
    i++;
  }
  if (p.n < 36) throw new Error('That OBJ file has no surfaces in it.');
  return weld(p.a.slice(0, p.n) as Float32Array);
}
/** Drop doubled faces and cap small gaps, the two things that most often stop a downloaded model being solid. */
function mend(s: Soup): { s: Soup; holes: number } {
  const n = s.v.length / 3,
    T = s.t,
    seen = new Set<string>(),
    keep: number[] = [];
  if (T.length > 6e6) return { s, holes: 0 };
  const K = (a: number, b: number) => a * n + b,
    half = new Map<number, number>();
  for (let i = 0; i < T.length; i += 3) {
    const q = [T[i], T[i + 1], T[i + 2]],
      k = [...q].sort((a, b) => a - b).join();
    if (seen.has(k)) continue;
    if (half.has(K(q[0], q[1])) || half.has(K(q[1], q[2])) || half.has(K(q[2], q[0]))) continue;
    seen.add(k);
    for (let e = 0; e < 3; e++) half.set(K(q[e], q[(e + 1) % 3]), 1);
    keep.push(...q);
  }
  const open = new Map<number, number>();
  for (const k of half.keys()) {
    const a = Math.floor(k / n),
      b = k % n;
    if (!half.has(K(b, a))) open.set(b, a);
  }
  const v = [...s.v] as any as number[];
  let holes = 0,
    big = v;
  void big;
  const extra: number[] = [];
  while (open.size) {
    const st = open.keys().next().value as number,
      loop = [st];
    let c = open.get(st)!;
    open.delete(st);
    while (c !== st && loop.length < 20000) {
      loop.push(c);
      const nx = open.get(c);
      if (nx === undefined) break;
      open.delete(c);
      c = nx;
    }
    if (c !== st || loop.length < 3) continue;
    holes++;
    const id = (s.v.length + extra.length) / 3;
    let x = 0,
      y = 0,
      z = 0;
    for (const i of loop) {
      x += s.v[i * 3];
      y += s.v[i * 3 + 1];
      z += s.v[i * 3 + 2];
    }
    if (loop.length === 3) keep.push(loop[0], loop[1], loop[2]);
    else {
      extra.push(x / loop.length, y / loop.length, z / loop.length);
      for (let i = 0; i < loop.length; i++) keep.push(loop[i], loop[(i + 1) % loop.length], id);
    }
  }
  const nv = new Float32Array(s.v.length + extra.length);
  nv.set(s.v);
  nv.set(extra, s.v.length);
  return { s: { v: nv, t: Uint32Array.from(keep) }, holes };
}
const solidOf = (s: Soup): any => {
  const tryIt = (q: Soup, merge = false) => {
    try {
      const m = new manifold.Mesh({ numProp: 3, vertProperties: q.v, triVerts: q.t });
      const k = merge ? (m.merge() ?? m) : m,
        o = new manifold.Manifold(k);
      if (o.status() === 'NoError' && !o.isEmpty()) return o;
      o.delete();
    } catch {
      /* not closed */
    }
    return null;
  };
  return tryIt(s) ?? tryIt(s, true);
};

// ---------- the store of big meshes: designs only hold their names ----------
interface Asset {
  soup: Soup;
  body: any | null;
  holes: number;
}
const assets = new Map<string, Asset>();
/** A mesh as one buffer (counts, then corners, then triangles) to store or send. */
export const pack = (s: Soup): ArrayBuffer => {
  const b = new ArrayBuffer(8 + s.v.byteLength + s.t.byteLength),
    h = new Uint32Array(b, 0, 2);
  h[0] = s.v.length;
  h[1] = s.t.length;
  new Float32Array(b, 8, s.v.length).set(s.v);
  new Uint32Array(b, 8 + s.v.byteLength, s.t.length).set(s.t);
  return b;
};
/** Registers a stored mesh asset by id, so nodes that use it can be built. Does nothing if it's already known. */
export function put(id: string, b: ArrayBuffer) {
  if (assets.has(id)) return;
  const h = new Uint32Array(b, 0, 2),
    s: Soup = { v: new Float32Array(b, 8, h[0]), t: new Uint32Array(b, 8 + h[0] * 4, h[1]) };
  let body = solidOf(s);
  if (body && body.volume() < 0) {
    const f = s.t.slice();
    for (let i = 0; i < f.length; i += 3) {
      const a = f[i];
      f[i] = f[i + 1];
      f[i + 1] = a;
    }
    body.delete();
    s.t = f;
    body = solidOf(s);
  }
  assets.set(id, { soup: s, body, holes: 0 });
}
/** Centre a fresh file on the mat, mend it if it leaks, and report what came in. */
export function intake(s: Soup): { data: ArrayBuffer; tris: number; closed: boolean; mended: number; size: V3 } {
  const lo = [1e30, 1e30, 1e30],
    hi = [-1e30, -1e30, -1e30];
  for (let i = 0; i < s.v.length; i += 3)
    for (let k = 0; k < 3; k++) {
      const x = s.v[i + k];
      if (x < lo[k]) lo[k] = x;
      if (x > hi[k]) hi[k] = x;
    }
  if (!lo.every(isFinite) || !hi.every(isFinite)) throw new Error('That file has broken numbers in it.');
  const c = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]];
  for (let i = 0; i < s.v.length; i++) s.v[i] -= c[i % 3];
  let o = solidOf(s),
    mended = 0;
  if (!o) {
    const m = mend(s),
      q = solidOf(m.s);
    if (q) {
      s = m.s;
      o = q;
      mended = Math.max(1, m.holes);
    }
  }
  const closed = !!o;
  o?.delete();
  return { data: pack(s), tris: s.t.length / 3, closed, mended, size: hi.map((v, i) => v - lo[i]) as V3 };
}

// ---------- working things out ----------
export const isMesh = (node: Node): boolean =>
  node.type === 'mesh' || isThread(node) || isSuit(node) || !!node.children?.some(isMesh);
const mat = (n: { pos: V3; q: number[] }) => {
  const [x, y, z, w] = n.q,
    p = n.pos;
  return [
    1 - 2 * (y * y + z * z),
    2 * (x * y + z * w),
    2 * (x * z - y * w),
    0,
    2 * (x * y - z * w),
    1 - 2 * (x * x + z * z),
    2 * (y * z + x * w),
    0,
    2 * (x * z + y * w),
    2 * (y * z - x * w),
    1 - 2 * (x * x + y * y),
    0,
    p[0],
    p[1],
    p[2],
    1,
  ];
};
const OPEN =
  "This mesh has gaps that couldn't be mended, so it can be moved, sized and exported, but not cut or joined.";
/** An exact part as a fine mesh body. */
export function meshed(s: any): any {
  const l = exactSolids(s).map((p: any) => {
    const m = p.mesh({ tolerance: 0.008, angularTolerance: 0.06 }),
      w = weldNear(m.vertices, m.triangles),
      o = solidOf(w);
    if (!o) throw new Error("That part couldn't be meshed cleanly.");
    return o;
  });
  return l.length === 1 ? l[0] : manifold.Manifold.union(l);
}
function weldNear(v: number[], t: number[]): Soup {
  const ids = new Map<string, number>(),
    o: number[] = [],
    map = new Uint32Array(v.length / 3),
    r: number[] = [];
  for (let i = 0; i < map.length; i++) {
    const k = `${Math.round(v[i * 3] * 2e4)},${Math.round(v[i * 3 + 1] * 2e4)},${Math.round(v[i * 3 + 2] * 2e4)}`;
    let id = ids.get(k);
    if (id === undefined) {
      ids.set(k, (id = o.length / 3));
      o.push(v[i * 3], v[i * 3 + 1], v[i * 3 + 2]);
    }
    map[i] = id;
  }
  for (let i = 0; i < t.length; i += 3) {
    const a = map[t[i]],
      b = map[t[i + 1]],
      c = map[t[i + 2]];
    if (a !== b && b !== c && a !== c) r.push(a, b, c);
  }
  return { v: Float32Array.from(o), t: Uint32Array.from(r) };
}
interface Got {
  body: any;
  errors: (string | null)[];
}
const cache = new Map<string, Got>();
/** A mesh node's solid body, built once per geometry and reused. */
export function body(node: Node): Got {
  const k = keyOf(node),
    h = cache.get(k);
  if (h) {
    cache.delete(k);
    cache.set(k, h);
    return h;
  }
  let g: Got;
  if (node.steps.length && isMesh(node)) {
    const prev = body({ ...node, steps: node.steps.slice(0, -1) }),
      st = node.steps[node.steps.length - 1];
    try {
      const b = apply(prev.body, st);
      if (b.isEmpty()) throw new Error('This step removes the whole shape.');
      g = { body: b, errors: [...prev.errors, null] };
    } catch (e: any) {
      g = {
        body: prev.body,
        errors: [...prev.errors, e?.constructor === Error ? e.message : "This step can't be done on a mesh."],
      };
    }
  } else g = { body: base(node), errors: isMesh(node) ? [] : solid(node).errors };
  cache.set(k, g);
  if (cache.size > 60) cache.delete(cache.keys().next().value!);
  return g; // the library frees what nothing points at
}
function base(node: Node): any {
  const k = scaleAllOf(node);
  // made as meshes, so built at their own size and then scaled (the rest are scaled in solid())
  if (k !== 1 && (isThread(node) || isSuit(node) || node.type === 'pk2e'))
    return base({ ...node, params: { ...node.params, scaleAll: 1 } }).scale(k);
  if (node.type === 'mesh') {
    const a = assets.get(node.params.asset);
    if (!a) throw new Error('The mesh for this part is missing. Import the file again.');
    if (!a.body) throw new Error(OPEN);
    return +node.params.scale === 1 ? a.body : a.body.scale(+node.params.scale);
  }
  if (isThread(node)) return threadBody(manifold, node);
  if (node.type === 'pk2e') {
    // a Sony E adapter with a screw front: the solid stops at the thread's inner size, and the real thread is cut here
    const t = adapterThread(node.params),
      b = meshed(solid(node).shape);
    return t
      ? b.subtract(tapTool(manifold, t[0], t[1], +node.params.tgap || 0, t[2] + 0.02).translate([0, 0, t[3] - t[2]]))
      : b;
  }
  if (isSuit(node)) return suitBody(manifold, node);
  if (!isMesh(node)) return meshed(solid(node).shape);
  const kids = (node.children || []).filter(node => !isLines(node)),
    at = (node: Node) => body(node).body.transform(mat(node)),
    so = kids.filter(node => !node.hole).map(at),
    ho = kids.filter(node => node.hole).map(at);
  let b = !so.length
    ? manifold.Manifold.union(ho)
    : so.length === 1
      ? so[0]
      : node.params.op === 'intersect'
        ? manifold.Manifold.intersection(so)
        : manifold.Manifold.union(so);
  if (so.length && ho.length) b = manifold.Manifold.difference([b, ...ho]);
  if (b.isEmpty()) throw new Error('Nothing is left of this shape.');
  return +node.params.scale === 1 ? b : b.scale(+node.params.scale);
}
function apply(b: any, s: Step): any {
  const bb = b.boundingBox(),
    mid = [0, 1, 2].map(i => (bb.min[i] + bb.max[i]) / 2);
  switch (s.type) {
    case 'flip': {
      const i = 'xyz'.indexOf(s.axis),
        n = [0, 0, 0];
      n[i] = 1;
      const d = [0, 0, 0];
      d[i] = 2 * mid[i];
      return b.mirror(n).translate(d);
    }
    case 'grid': {
      const l: any[] = [],
        N = [s.nx, s.ny, s.nz].map(v => Math.max(1, Math.round(v)));
      if (N[0] * N[1] * N[2] > 400) throw new Error('That is more than 400 copies. Use fewer.');
      for (let i = 0; i < N[0]; i++)
        for (let j = 0; j < N[1]; j++)
          for (let k = 0; k < N[2]; k++) l.push(b.translate([i * s.dx, j * s.dy, k * s.dz]));
      return manifold.Manifold.union(l);
    }
    case 'ring': {
      const n = Math.max(1, Math.round(s.n));
      if (n > 400) throw new Error('That is more than 400 copies. Use fewer.');
      const full = Math.abs(Math.abs(s.angle) - 360) < 1e-6,
        inc = full ? s.angle / n : s.angle / Math.max(1, n - 1),
        t = b.translate([s.r, 0, 0]);
      return manifold.Manifold.union(Array.from({ length: n }, (_, i) => t.rotate([0, 0, i * inc])));
    }
    case 'slice': {
      const i = 'xyz'.indexOf(s.axis),
        n = [0, 0, 0];
      n[i] = s.keep === 'high' ? 1 : -1;
      return b.trimByPlane(n, (bb.min[i] + s.v) * n[i]);
    }
    case 'thin':
      return b.simplify(Math.max(1e-4, s.v));
    case 'hollow': {
      throw new Error(
        'Hollow works on exact shapes. For a mesh, put a smaller copy inside it as a hole and group them.',
      );
    }
    case 'round': {
      const m = triMesh(b);
      if (!(s.v > 0)) return b;
      if (s.refs.some(ref => ref.k === 'mesh-all')) return fromTri(roundAll(m, s.v));
      const { sharp, runs } = sharpOf(m),
        picked = new Set<number>();
      for (const ref of s.refs) {
        const run = nearestRun(m, sharp, runs, ref.p);
        if (run >= 0) runs[run].forEach(i => picked.add(i));
      }
      if (!picked.size) throw new Error('The edges picked for rounding are no longer on this mesh.');
      return fromTri(roundEdges(m, { r: s.v, edges: [...picked].map(i => sharp[i]) }));
    }
  }
  throw new Error(
    "A mesh's edges can be rounded, but not bevelled, and its faces can't be pushed. Use an exact part for those.",
  );
}
/** A Manifold body as plain corners and triangles, corners shared. */
function triMesh(b: any): TriMesh {
  const m = b.getMesh(),
    np = m.numProp,
    V = m.vertProperties,
    n = V.length / np,
    pos = new Float64Array(n * 3);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) pos[i * 3 + k] = V[i * np + k];
  return { pos, tri: new Uint32Array(m.triVerts) };
}
/** Corners and triangles back into a Manifold body. */
function fromTri(out: TriMesh): any {
  let o: any;
  try {
    o = new manifold.Manifold(
      new manifold.Mesh({ numProp: 3, vertProperties: Float32Array.from(out.pos), triVerts: out.tri }),
    );
  } catch {
    throw new Error('Rounding with this radius folds the surface over on itself somewhere. Use a smaller radius.');
  }
  return o;
}
/** A mesh's sharp edges (more than 30° between the faces) and the runs they make. */
function sharpOf(m: TriMesh) {
  const sharp = sharpEdges(m, 30);
  return { sharp, runs: sharpRuns(m, sharp) };
}
/** The run of sharp edges passing nearest p. */
function nearestRun(m: TriMesh, sharp: Sharp[], runs: number[][], p: V3): number {
  let best = -1,
    bd = Infinity;
  runs.forEach((run, ri) => {
    for (const i of run) {
      const a = sharp[i].a * 3,
        c = sharp[i].b * 3,
        d = [m.pos[c] - m.pos[a], m.pos[c + 1] - m.pos[a + 1], m.pos[c + 2] - m.pos[a + 2]],
        L = d[0] ** 2 + d[1] ** 2 + d[2] ** 2,
        t =
          L > 0
            ? Math.max(
                0,
                Math.min(
                  1,
                  ((p[0] - m.pos[a]) * d[0] + (p[1] - m.pos[a + 1]) * d[1] + (p[2] - m.pos[a + 2]) * d[2]) / L,
                ),
              )
            : 0,
        e = Math.hypot(p[0] - m.pos[a] - d[0] * t, p[1] - m.pos[a + 1] - d[1] * t, p[2] - m.pos[a + 2] - d[2] * t);
      if (e < bd) [bd, best] = [e, ri];
    }
  });
  return best;
}
/** A mesh's sharp edges for picking: each run drawn as lines, with a reference that finds it again after changes. */
function meshEdges(b: any): { lines: Float32Array; edges: Built['edges'] } {
  const m = triMesh(b);
  if (m.tri.length / 3 > 1.5e6) return { lines: new Float32Array(), edges: [] };
  const { sharp, runs } = sharpOf(m);
  if (runs.length > 4000) return { lines: new Float32Array(), edges: [] };
  if (!runs.length) {
    // a smooth mesh (a photo scan, a sculpt): one stand-in edge, so Round can round everything tighter than the radius
    let top = 0;
    for (let v = 0; v < m.pos.length / 3; v++) if (m.pos[v * 3 + 2] > m.pos[top * 3 + 2]) top = v;
    const at: V3 = [m.pos[top * 3], m.pos[top * 3 + 1], m.pos[top * 3 + 2]];
    return {
      lines: new Float32Array(),
      edges: [
        {
          start: 0,
          count: 0,
          kind: 'mesh-all',
          m: at,
          a: at,
          b: at,
          len: 0,
          ref: { k: 'mesh-all', n: [0, 0, 1], p: at, d: [1, 0, 0] },
        },
      ],
    };
  }
  const lines: number[] = [],
    edges: Built['edges'] = [];
  const P = (v: number): V3 => [m.pos[v * 3], m.pos[v * 3 + 1], m.pos[v * 3 + 2]];
  for (const run of runs) {
    const start = lines.length / 3;
    let len = 0;
    for (const i of run) {
      const a = P(sharp[i].a),
        c = P(sharp[i].b);
      lines.push(...a, ...c);
      len += Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
    }
    const mid = sharp[run[run.length >> 1]],
      a = P(mid.a),
      c = P(mid.b),
      at: V3 = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2],
      dl = Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]) || 1,
      d: V3 = [(c[0] - a[0]) / dl, (c[1] - a[1]) / dl, (c[2] - a[2]) / dl];
    edges.push({
      start,
      count: run.length * 2,
      kind: 'mesh',
      m: at,
      a: P(sharp[run[0]].a),
      b: P(sharp[run[run.length - 1]].b),
      len,
      ref: { k: mid.convex ? 'mesh-out' : 'mesh-in', n: [0, 0, 0], p: at, d },
    });
  }
  return { lines: new Float32Array(lines), edges };
}
/** The same record build.ts makes, from a mesh body. */
export function buildMesh(node: Node): Built {
  const blank = { faces: [], edges: [], lines: new Float32Array() },
    out = (pos: Float32Array, nor: Float32Array, idx: Uint32Array, min: V3, max: V3, x: Partial<Built>): Built => ({
      id: node.id,
      key: keyOf(node),
      pos,
      nor,
      idx,
      ...blank,
      min,
      max,
      volume: 0,
      area: 0,
      errors: [],
      mesh: idx.length / 3,
      ...x,
    });
  if (node.type === 'mesh' && assets.get(node.params.asset) && !assets.get(node.params.asset)!.body) {
    const s = assets.get(node.params.asset)!.soup,
      k = +node.params.scale,
      pos = s.v.map(v => v * k),
      min: V3 = [1e30, 1e30, 1e30],
      max: V3 = [-1e30, -1e30, -1e30];
    for (let i = 0; i < pos.length; i++) {
      const a = i % 3;
      if (pos[i] < min[a]) min[a] = pos[i];
      if (pos[i] > max[a]) max[a] = pos[i];
    }
    return out(pos, smooth(pos, s.t), s.t.slice(), min, max, { open: true, errors: node.steps.map(() => OPEN) });
  }
  const g = body(node),
    f = g.body.calculateNormals(36),
    m = f.getMesh(),
    np = m.numProp,
    V = m.vertProperties,
    c = V.length / np,
    pos = new Float32Array(c * 3),
    nor = new Float32Array(c * 3);
  for (let i = 0; i < c; i++)
    for (let k = 0; k < 3; k++) {
      pos[i * 3 + k] = V[i * np + k];
      nor[i * 3 + k] = np > 5 ? V[i * np + 3 + k] : 0;
    }
  if (np < 6) nor.set(smooth(pos, m.triVerts));
  const bb = g.body.boundingBox(),
    r = { volume: g.body.volume(), area: g.body.surfaceArea() };
  f.delete();
  // sharp edges to pick, for meshes only (exact parts' edges come from build.ts)
  const sharp = isMesh(node) || node.type === 'mesh' ? meshEdges(g.body) : { lines: new Float32Array(), edges: [] };
  return out(pos, nor, new Uint32Array(m.triVerts), [...bb.min] as V3, [...bb.max] as V3, {
    ...r,
    errors: g.errors,
    ...sharp,
  });
}
function smooth(p: Float32Array, t: Uint32Array): Float32Array {
  const n = new Float32Array(p.length);
  for (let i = 0; i < t.length; i += 3) {
    const a = t[i] * 3,
      b = t[i + 1] * 3,
      c = t[i + 2] * 3,
      ux = p[b] - p[a],
      uy = p[b + 1] - p[a + 1],
      uz = p[b + 2] - p[a + 2],
      vx = p[c] - p[a],
      vy = p[c + 1] - p[a + 1],
      vz = p[c + 2] - p[a + 2],
      x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx;
    for (const k of [a, b, c]) {
      n[k] += x;
      n[k + 1] += y;
      n[k + 2] += z;
    }
  }
  for (let i = 0; i < n.length; i += 3) {
    const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1;
    n[i] /= l;
    n[i + 1] /= l;
    n[i + 2] /= l;
  }
  return n;
}

// ---------- files out ----------
/** Everything visible and solid, merged into one clean skin at full detail. */
export function skin(nodes: Node[]): { v: Float32Array; t: Uint32Array } {
  const l = nodes.filter(node => !node.hole && !node.hidden && !isLines(node));
  if (!l.length) throw new Error('There is nothing solid to export yet.');
  const open = l.filter(
      node => node.type === 'mesh' && assets.get(node.params.asset) && !assets.get(node.params.asset)!.body,
    ),
    shut = l.filter(node => !open.includes(node)),
    bits: Soup[] = [];
  if (shut.length) {
    const b = shut.map(node => body(node).body.transform(mat(node))),
      u = b.length === 1 ? b[0] : manifold.Manifold.union(b),
      m = u.getMesh(),
      np = m.numProp,
      c = m.vertProperties.length / np,
      v = new Float32Array(c * 3);
    for (let i = 0; i < c; i++) for (let k = 0; k < 3; k++) v[i * 3 + k] = m.vertProperties[i * np + k];
    bits.push({ v, t: new Uint32Array(m.triVerts) });
  }
  for (const n of open) {
    const s = assets.get(n.params.asset)!.soup,
      K = mat(n),
      k = +n.params.scale,
      v = new Float32Array(s.v.length);
    for (let i = 0; i < v.length; i += 3) {
      const x = s.v[i] * k,
        y = s.v[i + 1] * k,
        z = s.v[i + 2] * k;
      for (let a = 0; a < 3; a++) v[i + a] = K[a] * x + K[4 + a] * y + K[8 + a] * z + K[12 + a];
    }
    bits.push({ v, t: s.t });
  }
  if (bits.length === 1) return bits[0];
  const v = new Float32Array(bits.reduce((a, b) => a + b.v.length, 0)),
    t = new Uint32Array(bits.reduce((a, b) => a + b.t.length, 0));
  let a = 0,
    c = 0;
  for (const b of bits) {
    v.set(b.v, a);
    for (let i = 0; i < b.t.length; i++) t[c + i] = b.t[i] + a / 3;
    a += b.v.length;
    c += b.t.length;
  }
  return { v, t };
}
/** Triangles to a binary STL file. */
export function toSTL({ v, t }: Soup): ArrayBuffer {
  const n = t.length / 3,
    b = new ArrayBuffer(84 + n * 50),
    d = new DataView(b);
  d.setUint32(80, n, true);
  for (let i = 0, o = 84; i < n; i++, o += 50) {
    const a = t[i * 3] * 3,
      e = t[i * 3 + 1] * 3,
      c = t[i * 3 + 2] * 3,
      ux = v[e] - v[a],
      uy = v[e + 1] - v[a + 1],
      uz = v[e + 2] - v[a + 2],
      vx = v[c] - v[a],
      vy = v[c + 1] - v[a + 1],
      vz = v[c + 2] - v[a + 2],
      x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx,
      l = Math.hypot(x, y, z) || 1;
    d.setFloat32(o, x / l, true);
    d.setFloat32(o + 4, y / l, true);
    d.setFloat32(o + 8, z / l, true);
    let q = o + 12;
    for (const k of [a, e, c]) for (let j = 0; j < 3; j++, q += 4) d.setFloat32(q, v[k + j], true);
  }
  return b;
}
/** Triangles to an OBJ file, named name. */
export function toOBJ({ v, t }: Soup, name: string): ArrayBuffer {
  const out: string[] = [],
    enc = new TextEncoder();
  let s = `# Made with ${APP}, in millimetres\no ${name.replace(/\s+/g, '_')}\n`;
  const N = (x: number) => String(+x.toFixed(5));
  for (let i = 0; i < v.length; i += 3) {
    s += `v ${N(v[i])} ${N(v[i + 1])} ${N(v[i + 2])}\n`;
    if (s.length > 1e6) {
      out.push(s);
      s = '';
    }
  }
  for (let i = 0; i < t.length; i += 3) {
    s += `f ${t[i] + 1} ${t[i + 1] + 1} ${t[i + 2] + 1}\n`;
    if (s.length > 1e6) {
      out.push(s);
      s = '';
    }
  }
  out.push(s);
  const p = out.map(x => enc.encode(x)),
    r = new Uint8Array(p.reduce((a, x) => a + x.length, 0));
  let o = 0;
  for (const x of p) {
    r.set(x, o);
    o += x.length;
  }
  return r.buffer;
}
void replicad;
void place;
