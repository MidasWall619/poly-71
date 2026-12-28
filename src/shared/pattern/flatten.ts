// Sewing patterns: a part's surface cut along seams into panels, and each panel laid flat with as little stretch as
// possible.
//
// The surface is first made even (corners shared, long triangles split), then cut along the seams: flat planes
// through it (a centre line, side seams, rings round it) and lines drawn on it. Each piece the seams leave is a panel,
// unless it is left out (an opening such as a neck hole or the ends of a sleeve).
//
// Each panel is flattened in two steps: a conformal map first (least-squares conformal maps, Lévy et al. 2002), which
// keeps angles and gives a good start, then as-rigid-as-possible (Liu et al. 2008), which trades a little angle for
// true lengths, as fabric needs: every triangle in turn is made as close to its real shape as its neighbours allow.
// Where the surface curves both ways (a ball, a head) no flat piece can fit exactly; the stretch left is measured and
// shown, so more seams can go where it's high.

export type V3 = [number, number, number];
export type V2 = [number, number];
export interface Surface {
  pos: number[];
  tri: number[];
}
/** A seam plane: the surface is cut where it crosses the plane through p, facing n. */
export interface CutPlane {
  p: V3;
  n: V3;
  name?: string;
}
/** A region to leave out: everything on the side of the plane the normal points to. */
export type OpenSide = CutPlane;
export interface SeamPlan {
  planes: CutPlane[];
  /** Seams drawn on the surface: points on it, joined along the surface. */
  lines: V3[][];
  /** Regions to leave out (openings). */
  open: OpenSide[];
  /** Panels left out by a point in them. */
  skip: V3[];
}
export interface Panel {
  /** Triangles of the panel (indices into its own corners). */
  tri: number[];
  /** Its corners in 3D. */
  p3: V3[];
  /** Laid flat, mm. */
  p2: V2[];
  /** Which corner of the whole surface each corner is (for matching seams). */
  src: number[];
  /** Each triangle's stretch: the most any direction is stretched or squashed, as a fraction (0.02 = 2%). */
  stretch: number[];
  /** Real area and flat area, mm². */
  area3: number;
  area2: number;
  /** Outlines: the outer one first, then holes; each a loop of corner numbers. */
  loops: number[][];
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const P = (s: Surface, i: number): V3 => [s.pos[i * 3], s.pos[i * 3 + 1], s.pos[i * 3 + 2]];

/** Corners at the same place made one (the drawn mesh repeats them at every sharp edge). */
export function weld(pos: ArrayLike<number>, tri: ArrayLike<number>, tol = 1e-5): Surface {
  const map = new Map<string, number>(),
    out: number[] = [],
    idx: number[] = [];
  for (let i = 0; i < pos.length / 3; i++) {
    const k = `${Math.round(pos[i * 3] / tol)},${Math.round(pos[i * 3 + 1] / tol)},${Math.round(pos[i * 3 + 2] / tol)}`;
    let j = map.get(k);
    if (j === undefined) {
      j = out.length / 3;
      map.set(k, j);
      out.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
    }
    idx.push(j);
  }
  const t: number[] = [];
  for (let i = 0; i < tri.length; i += 3) {
    const a = idx[tri[i]],
      b = idx[tri[i + 1]],
      c = idx[tri[i + 2]];
    if (a !== b && b !== c && a !== c) t.push(a, b, c);
  }
  return { pos: out, tri: t };
}

const ekey = (a: number, b: number) => (a < b ? a * 4294967296 + b : b * 4294967296 + a);

/** Splits every edge longer than `most` (repeatedly), so the surface is evenly fine. */
export function refine(s: Surface, most: number, cap = 400000): Surface {
  let pos = s.pos.slice(),
    tri = s.tri.slice();
  for (let pass = 0; pass < 30; pass++) {
    const mids = new Map<number, number>();
    for (let t = 0; t < tri.length; t += 3)
      for (let e = 0; e < 3; e++) {
        const a = tri[t + e],
          b = tri[t + ((e + 1) % 3)],
          k = ekey(a, b);
        if (mids.has(k)) continue;
        if (len(sub(P({ pos, tri }, a), P({ pos, tri }, b))) > most) {
          mids.set(k, pos.length / 3);
          pos.push(
            (pos[a * 3] + pos[b * 3]) / 2,
            (pos[a * 3 + 1] + pos[b * 3 + 1]) / 2,
            (pos[a * 3 + 2] + pos[b * 3 + 2]) / 2,
          );
        }
      }
    if (!mids.size) break;
    const m = (a: number, b: number) => mids.get(ekey(a, b)) ?? -1,
      out: number[] = [];
    for (let t = 0; t < tri.length; t += 3) {
      const v = [tri[t], tri[t + 1], tri[t + 2]],
        mm = [m(v[0], v[1]), m(v[1], v[2]), m(v[2], v[0])],
        n = mm.filter(x => x >= 0).length;
      if (n === 0) out.push(...v);
      else if (n === 3) out.push(v[0], mm[0], mm[2], mm[0], v[1], mm[1], mm[2], mm[1], v[2], mm[0], mm[1], mm[2]);
      else if (n === 1) {
        const e = mm.findIndex(x => x >= 0);
        out.push(v[e], mm[e], v[(e + 2) % 3], mm[e], v[(e + 1) % 3], v[(e + 2) % 3]);
      } else {
        const e = mm.findIndex(x => x < 0),
          a = v[e],
          b = v[(e + 1) % 3],
          c = v[(e + 2) % 3],
          mbc = mm[(e + 1) % 3],
          mca = mm[(e + 2) % 3];
        out.push(mbc, c, mca);
        const q = { pos, tri };
        if (len(sub(P(q, a), P(q, mbc))) < len(sub(P(q, b), P(q, mca)))) out.push(a, b, mbc, a, mbc, mca);
        else out.push(a, b, mca, b, mbc, mca);
      }
    }
    tri = out;
    if (tri.length / 3 > cap) break;
  }
  return { pos, tri };
}

/** Cuts the surface along a plane: triangles crossing it are split so the cut runs along edges. */
function cutPlane(s: Surface, pl: CutPlane, eps: number): Surface {
  const pos = s.pos.slice(),
    nl = len(pl.n),
    n: V3 = [pl.n[0] / nl, pl.n[1] / nl, pl.n[2] / nl],
    d: number[] = [];
  for (let i = 0; i < pos.length / 3; i++) {
    let v = dot(sub(P(s, i), pl.p), n);
    if (Math.abs(v) < eps) v = 0;
    d.push(v);
  }
  const mids = new Map<number, number>(),
    mid = (a: number, b: number) => {
      const k = ekey(a, b);
      let m = mids.get(k);
      if (m === undefined) {
        const f = d[a] / (d[a] - d[b]);
        m = pos.length / 3;
        pos.push(
          pos[a * 3] + (pos[b * 3] - pos[a * 3]) * f,
          pos[a * 3 + 1] + (pos[b * 3 + 1] - pos[a * 3 + 1]) * f,
          pos[a * 3 + 2] + (pos[b * 3 + 2] - pos[a * 3 + 2]) * f,
        );
        d.push(0);
        mids.set(k, m);
      }
      return m;
    },
    out: number[] = [];
  for (let t = 0; t < s.tri.length; t += 3) {
    const v = [s.tri[t], s.tri[t + 1], s.tri[t + 2]],
      sg = v.map(i => Math.sign(d[i]));
    if (!(sg.includes(1) && sg.includes(-1))) {
      out.push(...v);
      continue;
    }
    // one corner on the plane: split through it; else the lone corner on its side gets a triangle, the rest two
    const zero = sg.indexOf(0);
    if (zero >= 0) {
      const a = v[zero],
        b = v[(zero + 1) % 3],
        c = v[(zero + 2) % 3],
        m = mid(b, c);
      out.push(a, b, m, a, m, c);
      continue;
    }
    const lone = sg.findIndex((x, i) => x !== sg[(i + 1) % 3] && x !== sg[(i + 2) % 3]),
      a = v[lone],
      b = v[(lone + 1) % 3],
      c = v[(lone + 2) % 3],
      mab = mid(a, b),
      mca = mid(c, a);
    out.push(a, mab, mca, mab, b, c, mab, c, mca);
  }
  return { pos, tri: out };
}

/** Edge → the triangles using it. */
function edgeTris(tri: number[]) {
  const m = new Map<number, number[]>();
  for (let t = 0; t < tri.length / 3; t++)
    for (let e = 0; e < 3; e++) {
      const k = ekey(tri[t * 3 + e], tri[t * 3 + ((e + 1) % 3)]),
        l = m.get(k);
      if (l) l.push(t);
      else m.set(k, [t]);
    }
  return m;
}

/** The shortest way between two corners along the surface's edges (Dijkstra). */
function walk(s: Surface, nbr: Map<number, number>[], from: number, to: number): number[] {
  const n = s.pos.length / 3,
    dist = new Float64Array(n).fill(Infinity),
    prev = new Int32Array(n).fill(-1),
    heap: [number, number][] = [[0, from]];
  dist[from] = 0;
  const push = (x: [number, number]) => {
    heap.push(x);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p][0] <= heap[i][0]) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  };
  const pop = () => {
    const top = heap[0],
      last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1,
          r = l + 1;
        let m = i;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };
  while (heap.length) {
    const [dv, v] = pop();
    if (v === to) break;
    if (dv > dist[v]) continue;
    for (const [w, L] of nbr[v]) {
      const nd = dv + L;
      if (nd < dist[w]) {
        dist[w] = nd;
        prev[w] = v;
        push([nd, w]);
      }
    }
  }
  if (!Number.isFinite(dist[to])) return [];
  const path = [to];
  while (path[path.length - 1] !== from) path.push(prev[path[path.length - 1]]);
  return path.reverse();
}

/** The nearest corner to a point. */
function nearestCorner(s: Surface, p: V3) {
  let best = 0,
    bd = Infinity;
  for (let i = 0; i < s.pos.length / 3; i++) {
    const d = (s.pos[i * 3] - p[0]) ** 2 + (s.pos[i * 3 + 1] - p[1]) ** 2 + (s.pos[i * 3 + 2] - p[2]) ** 2;
    if (d < bd) [bd, best] = [d, i];
  }
  return best;
}

export interface Cut {
  /** The evened, cut surface. */
  surf: Surface;
  /** Panel number of each triangle, or −1 if left out. */
  panelOf: Int32Array;
  /** How many panels. */
  count: number;
  /** Seam edges (keys), so outlines can say which panel is across each piece. */
  seams: Set<number>;
}

/** Cuts a surface into panels along a plan. `fine`: the longest edge allowed, mm. */
export function cutPanels(s0: Surface, plan: SeamPlan, fine: number): Cut {
  let s = refine(s0, fine);
  const size = Math.max(
      ...[0, 1, 2].map(k => {
        let lo = Infinity,
          hi = -Infinity;
        for (let i = k; i < s.pos.length; i += 3) ((lo = Math.min(lo, s.pos[i])), (hi = Math.max(hi, s.pos[i])));
        return hi - lo;
      }),
    ),
    eps = size * 1e-6;
  // openings are cut along too, so what is left out comes away cleanly
  const cuts = [...plan.planes, ...plan.open];
  for (const pl of cuts) s = cutPlane(s, pl, eps);
  const T = s.tri.length / 3,
    et = edgeTris(s.tri),
    seams = new Set<number>(),
    cen = (t: number): V3 =>
      [0, 1, 2].map(
        k => (s.pos[s.tri[t * 3] * 3 + k] + s.pos[s.tri[t * 3 + 1] * 3 + k] + s.pos[s.tri[t * 3 + 2] * 3 + k]) / 3,
      ) as V3;
  // plane seams: edges on a plane with the triangles either side on opposite sides of it
  for (const pl of cuts) {
    const nl = len(pl.n),
      n: V3 = [pl.n[0] / nl, pl.n[1] / nl, pl.n[2] / nl],
      side = (q: V3) => dot(sub(q, pl.p), n);
    for (const [k, ts] of et) {
      if (ts.length !== 2) continue;
      const a = Math.floor(k / 4294967296),
        b = k - a * 4294967296;
      if (Math.abs(side(P(s, a))) > eps * 10 || Math.abs(side(P(s, b))) > eps * 10) continue;
      if (side(cen(ts[0])) * side(cen(ts[1])) < 0) seams.add(k);
    }
  }
  // drawn seams: along the surface between their points
  if (plan.lines.some(l => l.length > 1)) {
    const nbr: Map<number, number>[] = Array.from({ length: s.pos.length / 3 }, () => new Map());
    for (const k of et.keys()) {
      const a = Math.floor(k / 4294967296),
        b = k - a * 4294967296,
        L = len(sub(P(s, a), P(s, b)));
      nbr[a].set(b, L);
      nbr[b].set(a, L);
    }
    for (const line of plan.lines) {
      const cs = line.map(q => nearestCorner(s, q));
      for (let i = 1; i < cs.length; i++) {
        const path = walk(s, nbr, cs[i - 1], cs[i]);
        for (let j = 1; j < path.length; j++) seams.add(ekey(path[j - 1], path[j]));
      }
    }
  }
  // panels: flood across edges that aren't seams
  const panelOf = new Int32Array(T).fill(-2);
  let count = 0;
  const tnb: number[][] = Array.from({ length: T }, () => []);
  for (const [k, ts] of et) if (ts.length === 2 && !seams.has(k)) (tnb[ts[0]].push(ts[1]), tnb[ts[1]].push(ts[0]));
  for (let t = 0; t < T; t++) {
    if (panelOf[t] !== -2) continue;
    const stack = [t];
    panelOf[t] = count;
    while (stack.length) {
      const u = stack.pop()!;
      for (const w of tnb[u])
        if (panelOf[w] === -2) {
          panelOf[w] = count;
          stack.push(w);
        }
    }
    count++;
  }
  // openings and skipped panels
  // a panel is in an opening if most of it is
  const out = new Uint8Array(count);
  const inOpen = new Float64Array(count),
    all = new Float64Array(count);
  for (let t = 0; t < T; t++) {
    const c = cen(t),
      a = len(cross(sub(P(s, s.tri[t * 3 + 1]), P(s, s.tri[t * 3])), sub(P(s, s.tri[t * 3 + 2]), P(s, s.tri[t * 3]))));
    all[panelOf[t]] += a;
    if (plan.open.some(o => dot(sub(c, o.p), o.n) > 0)) inOpen[panelOf[t]] += a;
  }
  for (let i = 0; i < count; i++) out[i] = inOpen[i] > all[i] * 0.5 ? 1 : 0;
  for (const q of plan.skip) {
    let best = -1,
      bd = Infinity;
    for (let t = 0; t < T; t++) {
      const d = len(sub(cen(t), q));
      if (d < bd) [bd, best] = [d, t];
    }
    if (best >= 0) out[panelOf[best]] = 1;
  }
  // number the kept panels 0..n−1
  const renum = new Int32Array(count).fill(-1);
  let k = 0;
  for (let i = 0; i < count; i++) if (!out[i]) renum[i] = k++;
  for (let t = 0; t < T; t++) panelOf[t] = renum[panelOf[t]];
  return { surf: s, panelOf, count: k, seams };
}

// ---------- a symmetric positive definite solver ----------
/**
 * A sparse symmetric positive definite matrix, factored once (Cholesky) after renumbering its rows to keep the
 * nonzeros near the diagonal (reverse Cuthill–McKee), then solved for as many right-hand sides as wanted.
 */
export class SPD {
  private perm: Int32Array;
  private inv: Int32Array;
  private first: Int32Array;
  private start: Int32Array;
  private L: Float64Array;
  constructor(n: number, entries: Map<number, number>[]) {
    // ordering: breadth first from a corner of least degree, by degree, reversed
    const deg = entries.map(m => m.size),
      order: number[] = [],
      seen = new Uint8Array(n);
    for (let s0 = 0; s0 < n; s0++) {
      if (seen[s0]) continue;
      let root = s0;
      for (let i = 0; i < n; i++) if (!seen[i] && deg[i] < deg[root]) root = i;
      const q = [root];
      seen[root] = 1;
      for (let h = 0; h < q.length; h++) {
        const v = q[h],
          ns = [...entries[v].keys()].filter(j => j !== v && !seen[j]).sort((a, b) => deg[a] - deg[b]);
        for (const j of ns) {
          seen[j] = 1;
          q.push(j);
        }
      }
      order.push(...q);
    }
    order.reverse();
    this.perm = Int32Array.from(order);
    this.inv = new Int32Array(n);
    order.forEach((v, i) => (this.inv[v] = i));
    // envelope: row i keeps columns first[i]..i
    this.first = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      let f = i;
      for (const j of entries[this.perm[i]].keys()) f = Math.min(f, this.inv[j]);
      this.first[i] = f;
    }
    this.start = new Int32Array(n + 1);
    for (let i = 0; i < n; i++) this.start[i + 1] = this.start[i] + (i - this.first[i] + 1);
    const L = (this.L = new Float64Array(this.start[n]));
    for (let i = 0; i < n; i++)
      for (const [j, v] of entries[this.perm[i]]) {
        const jj = this.inv[j];
        if (jj <= i) L[this.start[i] + jj - this.first[i]] += v;
      }
    // Cholesky in place, row by row
    for (let i = 0; i < n; i++) {
      const fi = this.first[i],
        si = this.start[i];
      for (let j = fi; j <= i; j++) {
        const fj = this.first[j],
          sj = this.start[j],
          k0 = Math.max(fi, fj);
        let sum = L[si + j - fi];
        for (let k = k0; k < j; k++) sum -= L[si + k - fi] * L[sj + k - fj];
        if (j < i) L[si + j - fi] = sum / L[sj + j - fj];
        else {
          if (!(sum > 0))
            throw new Error('The flattening went wrong: the panel may be folded or have a pinched corner.');
          L[si + i - fi] = Math.sqrt(sum);
        }
      }
    }
  }
  solve(b: ArrayLike<number>): Float64Array {
    const n = this.perm.length,
      y = new Float64Array(n),
      L = this.L;
    for (let i = 0; i < n; i++) {
      const fi = this.first[i],
        si = this.start[i];
      let sum = b[this.perm[i]];
      for (let k = fi; k < i; k++) sum -= L[si + k - fi] * y[k];
      y[i] = sum / L[si + i - fi];
    }
    for (let i = n - 1; i >= 0; i--) {
      y[i] /= L[this.start[i] + i - this.first[i]];
      const fi = this.first[i],
        si = this.start[i];
      for (let k = fi; k < i; k++) y[k] -= L[si + k - fi] * y[i];
    }
    const x = new Float64Array(n);
    for (let i = 0; i < n; i++) x[this.perm[i]] = y[i];
    return x;
  }
}

/** A triangle's own flat corners (first at the origin, second along x). */
function flatTri(a: V3, b: V3, c: V3): [V2, V2, V2] {
  const e1 = sub(b, a),
    L = len(e1),
    x: V3 = [e1[0] / L, e1[1] / L, e1[2] / L],
    nrm = cross(e1, sub(c, a)),
    y = cross(nrm, x),
    yl = len(y) || 1;
  const ac = sub(c, a);
  return [
    [0, 0],
    [L, 0],
    [dot(ac, x), dot(ac, [y[0] / yl, y[1] / yl, y[2] / yl])],
  ];
}

/** Lays one panel flat. Throws if it can't be (closed all round: it needs a seam to open it). */
export function flattenPanel(cut: Cut, which: number, rounds = 40): Panel {
  const s = cut.surf,
    ts: number[] = [];
  for (let t = 0; t < s.tri.length / 3; t++) if (cut.panelOf[t] === which) ts.push(t);
  // Corners of the panel: a surface corner is split wherever a seam runs through the panel to it (a slit), so a
  // seam drawn into a panel opens it there. Triangle corners joined across edges that aren't seams are one corner.
  const parent = new Int32Array(ts.length * 3).map((_, i) => i),
    find = (i: number): number => {
      while (parent[i] !== i) i = parent[i] = parent[parent[i]];
      return i;
    },
    at = new Map<number, number>();
  ts.forEach((t, k) => at.set(t, k));
  const edges = new Map<number, [number, number][]>();
  ts.forEach((t, k) => {
    for (let e = 0; e < 3; e++) {
      const key = ekey(s.tri[t * 3 + e], s.tri[t * 3 + ((e + 1) % 3)]),
        l = edges.get(key);
      if (l) l.push([k, e]);
      else edges.set(key, [[k, e]]);
    }
  });
  for (const [key, l] of edges) {
    if (l.length !== 2 || cut.seams.has(key)) continue;
    const [[k1, e1], [k2, e2]] = l,
      v1 = [s.tri[ts[k1] * 3 + e1], s.tri[ts[k1] * 3 + ((e1 + 1) % 3)]];
    for (const v of v1) {
      const c1 = k1 * 3 + [0, 1, 2].find(e => s.tri[ts[k1] * 3 + e] === v)!,
        c2 = k2 * 3 + [0, 1, 2].find(e => s.tri[ts[k2] * 3 + e] === v)!;
      parent[find(c1)] = find(c2);
    }
    void e2;
  }
  const local = new Map<number, number>(),
    src: number[] = [],
    tri: number[] = [];
  ts.forEach((t, k) => {
    for (let e = 0; e < 3; e++) {
      const r = find(k * 3 + e);
      let l = local.get(r);
      if (l === undefined) {
        l = src.length;
        local.set(r, l);
        src.push(s.tri[t * 3 + e]);
      }
      tri.push(l);
    }
  });
  const n = src.length,
    p3 = src.map(v => P(s, v)),
    T = tri.length / 3;
  // outline loops: edges used by one triangle of the panel
  const et = edgeTris(tri),
    next = new Map<number, number>();
  for (const [k, l] of et) {
    if (l.length !== 1) continue;
    const t = l[0];
    for (let e = 0; e < 3; e++) {
      const a = tri[t * 3 + e],
        b = tri[t * 3 + ((e + 1) % 3)];
      if (ekey(a, b) === k) next.set(a, b);
    }
  }
  if (!next.size)
    throw new Error(
      'One piece is closed all round, like a ball, so it can\u2019t be laid flat. Add a seam to open it.',
    );
  const loops: number[][] = [],
    seen = new Set<number>();
  for (const st of next.keys()) {
    if (seen.has(st)) continue;
    const loop: number[] = [];
    let v = st;
    while (!seen.has(v) && next.has(v)) {
      seen.add(v);
      loop.push(v);
      v = next.get(v)!;
    }
    if (loop.length > 2) loops.push(loop);
  }
  const loopLen3 = (l: number[]) => l.reduce((a, v, i) => a + len(sub(p3[v], p3[l[(i + 1) % l.length]])), 0);
  const outer = loops.reduce((a, l) => (loopLen3(l) > loopLen3(a) ? l : a), loops[0]);

  // 1. a conformal start (least-squares conformal maps): two far-apart outline corners pinned, every triangle's
  // shape kept as nearly as possible up to size
  const flat: [V2, V2, V2][] = [];
  for (let t = 0; t < T; t++) flat.push(flatTri(p3[tri[t * 3]], p3[tri[t * 3 + 1]], p3[tri[t * 3 + 2]]));
  let pa = outer[0],
    pb = outer[0],
    far = 0;
  for (const v of outer) {
    const d = len(sub(p3[v], p3[outer[0]]));
    if (d > far) [far, pb] = [d, v];
  }
  for (const v of outer) {
    const d = len(sub(p3[v], p3[pb]));
    if (d > far) [far, pa] = [d, v];
  }
  const pins = new Map<number, V2>([
      [pa, [0, 0]],
      [pb, [len(sub(p3[pa], p3[pb])), 0]],
    ]),
    lcol = new Int32Array(n).fill(-1);
  let nf = 0;
  for (let v = 0; v < n; v++) if (!pins.has(v)) lcol[v] = nf++;
  const AtA: Map<number, number>[] = Array.from({ length: nf * 2 }, () => new Map()),
    Atb = new Float64Array(nf * 2);
  for (let t = 0; t < T; t++) {
    const f = flat[t],
      A2 = Math.abs(f[1][0] * f[2][1] - f[2][0] * f[1][1]),
      k = 1 / Math.sqrt(Math.max(A2, 1e-18));
    for (const part of [0, 1]) {
      // real part: Σ a U − b V; imaginary: Σ b U + a V, with W_j = (x_{j+2} − x_{j+1}) + i (y_{j+2} − y_{j+1})
      const cs: number[] = [],
        vs: number[] = [];
      let rhs = 0;
      for (let j = 0; j < 3; j++) {
        const a = (f[(j + 2) % 3][0] - f[(j + 1) % 3][0]) * k,
          b = (f[(j + 2) % 3][1] - f[(j + 1) % 3][1]) * k,
          v = tri[t * 3 + j],
          cu = part ? b : a,
          cv = part ? a : -b,
          pin = pins.get(v);
        if (pin) rhs -= cu * pin[0] + cv * pin[1];
        else {
          cs.push(lcol[v] * 2, lcol[v] * 2 + 1);
          vs.push(cu, cv);
        }
      }
      for (let x = 0; x < cs.length; x++) {
        Atb[cs[x]] += vs[x] * rhs;
        for (let y = 0; y < cs.length; y++) AtA[cs[x]].set(cs[y], (AtA[cs[x]].get(cs[y]) ?? 0) + vs[x] * vs[y]);
      }
    }
  }
  let p2: V2[];
  {
    const sol = new SPD(nf * 2, AtA).solve(Atb);
    p2 = Array.from({ length: n }, (_, v) => pins.get(v) ?? ([sol[lcol[v] * 2], sol[lcol[v] * 2 + 1]] as V2));
  }
  // conformal maps come out at any size: scale to the real area so the next step starts close
  {
    let a2 = 0,
      a3 = 0;
    for (let t = 0; t < T; t++) {
      const [u0, u1, u2] = [p2[tri[t * 3]], p2[tri[t * 3 + 1]], p2[tri[t * 3 + 2]]],
        f = flat[t];
      a2 += Math.abs((u1[0] - u0[0]) * (u2[1] - u0[1]) - (u2[0] - u0[0]) * (u1[1] - u0[1])) / 2;
      a3 += Math.abs(f[1][0] * f[2][1] - f[2][0] * f[1][1]) / 2;
    }
    const k = Math.sqrt(a3 / (a2 || 1));
    p2 = p2.map(([x, y]) => [x * k, y * k]);
  }

  // 2. as-rigid-as-possible: each triangle's best turn towards its real shape, then everything solved together
  const cot = (a: V2, b: V2, c: V2) => {
    const u = [b[0] - a[0], b[1] - a[1]],
      v = [c[0] - a[0], c[1] - a[1]],
      cr = u[0] * v[1] - u[1] * v[0];
    return Math.abs(cr) < 1e-18 ? 0 : (u[0] * v[0] + u[1] * v[1]) / Math.abs(cr);
  };
  const w: number[][] = flat.map(f =>
    [0, 1, 2].map(j => Math.max(0.01, cot(f[j], f[(j + 1) % 3], f[(j + 2) % 3]) / 2)),
  );
  // corner `pin` held still (it only stops the whole piece sliding); the rest solved for
  const pin = outer[0],
    col = new Int32Array(n).fill(-1);
  let m = 0;
  for (let v = 0; v < n; v++) if (v !== pin) col[v] = m++;
  const ent: Map<number, number>[] = Array.from({ length: m }, () => new Map());
  for (let t = 0; t < T; t++)
    for (let j = 0; j < 3; j++) {
      const a = tri[t * 3 + ((j + 1) % 3)],
        b = tri[t * 3 + ((j + 2) % 3)],
        ww = w[t][j],
        ia = col[a],
        ib = col[b];
      if (ia >= 0) ent[ia].set(ia, (ent[ia].get(ia) ?? 0) + ww);
      if (ib >= 0) ent[ib].set(ib, (ent[ib].get(ib) ?? 0) + ww);
      if (ia >= 0 && ib >= 0) {
        ent[ia].set(ib, (ent[ia].get(ib) ?? 0) - ww);
        ent[ib].set(ia, (ent[ib].get(ia) ?? 0) - ww);
      }
    }
  const arap = new SPD(m, ent);
  for (let round = 0; round < rounds; round++) {
    const R: [number, number][] = [];
    for (let t = 0; t < T; t++) {
      let a = 0,
        b = 0,
        c = 0,
        d = 0;
      for (let j = 0; j < 3; j++) {
        const i0 = (j + 1) % 3,
          i1 = (j + 2) % 3,
          u0 = p2[tri[t * 3 + i0]],
          u1 = p2[tri[t * 3 + i1]],
          du = [u0[0] - u1[0], u0[1] - u1[1]],
          dx = [flat[t][i0][0] - flat[t][i1][0], flat[t][i0][1] - flat[t][i1][1]],
          ww = w[t][j];
        a += ww * du[0] * dx[0];
        b += ww * du[0] * dx[1];
        c += ww * du[1] * dx[0];
        d += ww * du[1] * dx[1];
      }
      const ang = Math.atan2(c - b, a + d);
      R.push([Math.cos(ang), Math.sin(ang)]);
    }
    const bx = new Float64Array(m),
      by = new Float64Array(m),
      pp = p2[pin];
    for (let t = 0; t < T; t++)
      for (let j = 0; j < 3; j++) {
        const i0 = (j + 1) % 3,
          i1 = (j + 2) % 3,
          a = tri[t * 3 + i0],
          b = tri[t * 3 + i1],
          dx = [flat[t][i0][0] - flat[t][i1][0], flat[t][i0][1] - flat[t][i1][1]],
          [cs, sn] = R[t],
          rx = cs * dx[0] - sn * dx[1],
          ry = sn * dx[0] + cs * dx[1],
          ww = w[t][j];
        if (col[a] >= 0) {
          bx[col[a]] += ww * rx;
          by[col[a]] += ww * ry;
          if (b === pin) {
            bx[col[a]] += ww * pp[0];
            by[col[a]] += ww * pp[1];
          }
        }
        if (col[b] >= 0) {
          bx[col[b]] -= ww * rx;
          by[col[b]] -= ww * ry;
          if (a === pin) {
            bx[col[b]] += ww * pp[0];
            by[col[b]] += ww * pp[1];
          }
        }
      }
    const X = arap.solve(bx),
      Y = arap.solve(by);
    p2 = Array.from({ length: n }, (_, v) => (v === pin ? pp : ([X[col[v]], Y[col[v]]] as V2)));
  }
  // a flipped piece (seen from the back) is mirrored to face up
  let signed = 0;
  for (let t = 0; t < T; t++) {
    const [a, b, c] = [p2[tri[t * 3]], p2[tri[t * 3 + 1]], p2[tri[t * 3 + 2]]];
    signed += (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
  }
  if (signed < 0) p2 = p2.map(([x2, y2]) => [x2, -y2]);
  // stretch per triangle: the singular values of its flat shape against its real one
  const stretch: number[] = [];
  let area3 = 0,
    area2 = 0;
  for (let t = 0; t < T; t++) {
    const f = flat[t],
      u = [p2[tri[t * 3]], p2[tri[t * 3 + 1]], p2[tri[t * 3 + 2]]],
      // J maps the real triangle's edges to the flat one's: J [e1 e2] = [g1 g2]
      e1 = [f[1][0] - f[0][0], f[1][1] - f[0][1]],
      e2 = [f[2][0] - f[0][0], f[2][1] - f[0][1]],
      g1 = [u[1][0] - u[0][0], u[1][1] - u[0][1]],
      g2 = [u[2][0] - u[0][0], u[2][1] - u[0][1]],
      det = e1[0] * e2[1] - e2[0] * e1[1],
      J = [
        (g1[0] * e2[1] - g2[0] * e1[1]) / det,
        (g2[0] * e1[0] - g1[0] * e2[0]) / det,
        (g1[1] * e2[1] - g2[1] * e1[1]) / det,
        (g2[1] * e1[0] - g1[1] * e2[0]) / det,
      ],
      q = J[0] * J[0] + J[1] * J[1] + J[2] * J[2] + J[3] * J[3],
      dj = J[0] * J[3] - J[1] * J[2],
      s1 = Math.sqrt((q + Math.sqrt(Math.max(0, q * q - 4 * dj * dj))) / 2),
      s2 = Math.abs(dj) / (s1 || 1);
    stretch.push(Math.max(Math.abs(s1 - 1), Math.abs(s2 - 1)));
    area3 += Math.abs(det) / 2;
    area2 += Math.abs(g1[0] * g2[1] - g2[0] * g1[1]) / 2;
  }
  // outer loop first, and each loop in 2D going round counter-clockwise (holes clockwise)
  const loopArea = (l: number[]) => {
    let a = 0;
    for (let i = 0; i < l.length; i++) {
      const p = p2[l[i]],
        q = p2[l[(i + 1) % l.length]];
      a += p[0] * q[1] - q[0] * p[1];
    }
    return a / 2;
  };
  loops.sort((x2, y2) => Math.abs(loopArea(y2)) - Math.abs(loopArea(x2)));
  loops.forEach((l, i) => {
    if (loopArea(l) > 0 !== (i === 0)) l.reverse();
  });
  return { tri, p3, p2, src, stretch, area3, area2, loops };
}
