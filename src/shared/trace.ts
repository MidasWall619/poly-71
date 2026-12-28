// Turning pictures into outlines. Works in picture pixels (y down); the sketch converts to millimetres.
//  Edges    how strong an edge is at every pixel, and which way it runs
//  Wire     the magnetic lasso: the cheapest path along edges between two points ("live wire")
//  wand     one-tap: grow from a colour, then follow the border
//  fit      replace thousands of pixel steps with a few straight lines and true arcs
//  flatten  undo camera tilt using four corners of something rectangular
import { arcFrom3 } from './sketch2d';
import type { Entity, V2 } from './types';
/** A picture's pixels (RGBA), as ImageData gives them. */
export interface Pixels {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

function blur(src: Float32Array, w: number, h: number): Float32Array {
  // 1-4-6-4-1 both ways
  const t = new Float32Array(src.length),
    o = new Float32Array(src.length),
    K = [1, 4, 6, 4, 1].map(v => v / 16);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let k = -2; k < 3; k++) s += K[k + 2] * src[y * w + Math.min(w - 1, Math.max(0, x + k))];
      t[y * w + x] = s;
    }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let k = -2; k < 3; k++) s += K[k + 2] * t[Math.min(h - 1, Math.max(0, y + k)) * w + x];
      o[y * w + x] = s;
    }
  return o;
}
/** Edge strength across a picture, for the magnetic lasso and one-tap outlines. */
export class Edges {
  w: number;
  h: number;
  ch: Float32Array[] = [];
  mag: Float32Array;
  gx: Float32Array;
  gy: Float32Array;
  cost: Uint8Array;
  constructor(p: Pixels) {
    const w = (this.w = p.width),
      h = (this.h = p.height),
      n = w * h;
    this.mag = new Float32Array(n);
    this.gx = new Float32Array(n);
    this.gy = new Float32Array(n);
    this.cost = new Uint8Array(n);
    for (let c = 0; c < 3; c++) {
      const f = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const a = p.data[i * 4 + 3] / 255;
        f[i] = p.data[i * 4 + c] * a + 255 * (1 - a);
      }
      this.ch.push(blur(f, w, h));
    }
    for (const f of this.ch)
      for (let y = 1; y < h - 1; y++)
        for (let x = 1; x < w - 1; x++) {
          const i = y * w + x,
            a = f[i - w - 1],
            b = f[i - w],
            c = f[i - w + 1],
            d = f[i - 1],
            e = f[i + 1],
            g = f[i + w - 1],
            q = f[i + w],
            r = f[i + w + 1],
            X = (c + 2 * e + r - a - 2 * d - g) / 8,
            Y = (g + 2 * q + r - a - 2 * b - c) / 8,
            m = Math.hypot(X, Y);
          if (m > this.mag[i]) {
            this.mag[i] = m;
            this.gx[i] = X;
            this.gy[i] = Y;
          }
        } // strongest colour channel wins, so red on green still counts
    const s: number[] = [];
    for (let i = 0; i < n; i += 7) if (this.mag[i] > 1.5) s.push(this.mag[i]);
    s.sort((a, b) => a - b);
    const top = Math.max(6, s[Math.floor(s.length * 0.93)] || 6);
    for (let i = 0; i < n; i++) this.mag[i] /= top; // kept above 1 where it is: the peak matters for finding an edge's exact middle
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x,
          m = this.mag[i],
          l = Math.hypot(this.gx[i], this.gy[i]) || 1,
          ux = Math.round(this.gx[i] / l),
          uy = Math.round(this.gy[i] / l),
          A = this.at(x + ux, y + uy),
          B = this.at(x - ux, y - uy),
          crest = m > 0.04 && m >= A && m >= B;
        this.cost[i] = Math.round(2 + 60 * (1 - Math.min(1, m)) ** 1.6 * (crest ? 0.45 : 1) + (crest ? 0 : 6));
      }
  }
  at(x: number, y: number) {
    return x < 0 || y < 0 || x >= this.w || y >= this.h ? 0 : this.mag[y * this.w + x];
  }
  /** The strongest edge near a point, favouring close ones. Null when nothing there is sharper than `contrast`. */
  pull(x: number, y: number, r: number, contrast: number): V2 | null {
    let b: V2 | null = null,
      bs = 0;
    for (let j = Math.ceil(y - r); j <= y + r; j++)
      for (let i = Math.ceil(x - r); i <= x + r; i++) {
        const d = Math.hypot(i - x, j - y);
        if (d > r) continue;
        const m = this.at(i, j);
        if (m < contrast) continue;
        const s = Math.min(1.25, m) * (1 - 0.62 * (d / r) ** 1.5);
        if (s > bs) {
          bs = s;
          b = [i, j];
        }
      }
    return b;
  }
  /** Slide a pixel onto the true crest of its edge, to a fraction of a pixel. */
  refine(p: V2, reach = 1.5): V2 {
    const x = Math.round(p[0]),
      y = Math.round(p[1]),
      i = y * this.w + x;
    if (x < 2 || y < 2 || x > this.w - 3 || y > this.h - 3 || this.mag[i] < 0.08) return p;
    const l = Math.hypot(this.gx[i], this.gy[i]) || 1,
      ux = this.gx[i] / l,
      uy = this.gy[i] / l,
      S = (t: number) => this.soft(x + ux * t, y + uy * t);
    let bt = 0,
      bm = -1;
    for (let t = -reach; t <= reach; t += 0.5) {
      const m = S(t);
      if (m > bm) {
        bm = m;
        bt = t;
      }
    }
    const a = S(bt - 0.5),
      c = S(bt + 0.5),
      d = a - 2 * bm + c,
      s = Math.abs(d) > 1e-6 ? Math.max(-0.5, Math.min(0.5, (0.25 * (a - c)) / d)) : 0;
    return [x + ux * (bt + s), y + uy * (bt + s)];
  }
  private soft(x: number, y: number) {
    const i = Math.floor(x),
      j = Math.floor(y),
      u = x - i,
      v = y - j;
    return (
      (this.at(i, j) * (1 - u) + this.at(i + 1, j) * u) * (1 - v) +
      (this.at(i, j + 1) * (1 - u) + this.at(i + 1, j + 1) * u) * v
    );
  }
}

/** All cheapest paths out of one anchor, worked out only as far as they're needed. */
export class Wire {
  private x0: number;
  private y0: number;
  private W: number;
  private H: number;
  private dist: Uint32Array;
  private from: Int32Array;
  private done: Uint8Array;
  private heap: number[][] = [];
  private level = 0;
  constructor(
    private e: Edges,
    public seed: V2,
    reach = 300,
  ) {
    const s: V2 = [Math.round(seed[0]), Math.round(seed[1])];
    this.seed = s;
    this.x0 = Math.max(0, s[0] - reach);
    this.y0 = Math.max(0, s[1] - reach);
    this.W = Math.min(e.w, s[0] + reach) - this.x0;
    this.H = Math.min(e.h, s[1] + reach) - this.y0;
    const n = this.W * this.H;
    this.dist = new Uint32Array(n).fill(0xffffffff);
    this.from = new Int32Array(n).fill(-1);
    this.done = new Uint8Array(n);
    const i = (s[1] - this.y0) * this.W + s[0] - this.x0;
    this.dist[i] = 0;
    this.heap[0] = [i];
  }
  path(to: V2): V2[] {
    const W = this.W,
      H = this.H,
      x = Math.max(0, Math.min(W - 1, Math.round(to[0]) - this.x0)),
      y = Math.max(0, Math.min(H - 1, Math.round(to[1]) - this.y0)),
      goal = y * W + x;
    while (!this.done[goal]) {
      let b = this.heap[this.level];
      while ((!b || !b.length) && this.level < this.heap.length) b = this.heap[++this.level];
      if (!b) break;
      const i = b.pop()!;
      if (this.done[i]) continue;
      this.done[i] = 1;
      const cx = i % W,
        cy = (i / W) | 0,
        d = this.dist[i];
      for (let dy = -1; dy < 2; dy++)
        for (let dx = -1; dx < 2; dx++) {
          if (!dx && !dy) continue;
          const nx = cx + dx,
            ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          const j = ny * W + nx;
          if (this.done[j]) continue;
          const c = this.e.cost[(ny + this.y0) * this.e.w + nx + this.x0],
            v = d + (dx && dy ? Math.round(c * 1.414) : c);
          if (v < this.dist[j]) {
            this.dist[j] = v;
            this.from[j] = i;
            (this.heap[v] ??= []).push(j);
          }
        }
    }
    const o: V2[] = [];
    for (let i = goal, g = 0; i >= 0 && g < 1e5; i = this.from[i], g++)
      o.push([(i % W) + this.x0, ((i / W) | 0) + this.y0]);
    return o.reverse();
  }
}

/** Grow from a tapped colour, then return the outline of the object and any holes in it. Tapping the background works too. */
export function wand(e: Edges, x: number, y: number, tol: number): V2[][] {
  const { w, h } = e,
    n = w * h,
    m = new Uint8Array(n),
    s = Math.round(y) * w + Math.round(x),
    col = e.ch.map(c => c[s]),
    st = [s],
    T = tol * tol * 3;
  m[s] = 1;
  const near = (i: number, j: number) => {
    let a = 0,
      b = 0;
    for (let c = 0; c < 3; c++) {
      a += (e.ch[c][i] - col[c]) ** 2;
      b += (e.ch[c][i] - e.ch[c][j]) ** 2;
    }
    return a < T && b < T * 0.12;
  };
  while (st.length) {
    const i = st.pop()!,
      X = i % w;
    for (const j of [X ? i - 1 : -1, X < w - 1 ? i + 1 : -1, i - w, i + w])
      if (j >= 0 && j < n && !m[j] && near(j, i)) {
        m[j] = 1;
        st.push(j);
      }
  }
  let rim = 0,
    on = 0;
  for (let i = 0; i < w; i++) {
    on += m[i] + m[n - 1 - i];
    rim += 2;
  }
  for (let j = 0; j < h; j++) {
    on += m[j * w] + m[j * w + w - 1];
    rim += 2;
  }
  const back = on / rim > 0.45;
  if (back) {
    for (let i = 0; i < n; i++) {
      let a = 0;
      for (let c = 0; c < 3; c++) a += (e.ch[c][i] - col[c]) ** 2;
      m[i] = m[i] || a < T * 0.7 ? 0 : 1;
    }
  } // that was the background: the object is everything else, minus holes showing the same colour
  const lab = new Int32Array(n),
    areas = [0];
  for (let i = 0; i < n; i++)
    if (m[i] && !lab[i]) {
      const id = areas.length;
      let a = 0;
      const q = [i];
      lab[i] = id;
      while (q.length) {
        const k = q.pop()!;
        a++;
        const X = k % w;
        for (const j of [X ? k - 1 : -1, X < w - 1 ? k + 1 : -1, k - w, k + w])
          if (j >= 0 && j < n && m[j] && !lab[j]) {
            lab[j] = id;
            q.push(j);
          }
      }
      areas.push(a);
    }
  const keep = back ? areas.indexOf(Math.max(...areas)) : lab[s];
  if (!keep || areas[keep] < 30) return [];
  const f = new Float32Array(n);
  for (let i = 0; i < n; i++) f[i] = lab[i] === keep ? 1 : 0;
  const g = blur(f, w, h),
    min = Math.max(40, areas[keep] * 0.0015);
  return contours(g, w, h)
    .filter(l => Math.abs(area(l)) > min)
    .map(l => l.map(p => e.refine(p, 2)))
    .sort((a, b) => Math.abs(area(b)) - Math.abs(area(a)));
}
/** Signed area of a polygon (positive when counter-clockwise). */
export const area = (p: V2[]) => {
  let s = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i],
      b = p[(i + 1) % p.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
};
function contours(f: Float32Array, w: number, h: number): V2[][] {
  // marching squares at one half, stitched into loops
  const v = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : f[y * w + x]),
    next = new Map<string, [string, V2]>(),
    K = (p: V2) => p[0].toFixed(4) + ',' + p[1].toFixed(4);
  for (let y = -1; y < h; y++)
    for (let x = -1; x < w; x++) {
      const a = v(x, y),
        b = v(x + 1, y),
        c = v(x + 1, y + 1),
        d = v(x, y + 1),
        k = (a > 0.5 ? 8 : 0) | (b > 0.5 ? 4 : 0) | (c > 0.5 ? 2 : 0) | (d > 0.5 ? 1 : 0);
      if (!k || k === 15) continue;
      const z = (p: number, q: number) => (0.5 - p) / (q - p),
        N: V2 = [x + z(a, b), y],
        E: V2 = [x + 1, y + z(b, c)],
        S: V2 = [x + z(d, c), y + 1],
        Q: V2 = [x, y + z(a, d)];
      const L = (
        {
          1: [[Q, S]],
          2: [[S, E]],
          3: [[Q, E]],
          4: [[E, N]],
          5: [
            [Q, N],
            [E, S],
          ],
          6: [[S, N]],
          7: [[Q, N]],
          8: [[N, Q]],
          9: [[N, S]],
          10: [
            [N, E],
            [S, Q],
          ],
          11: [[N, E]],
          12: [[E, Q]],
          13: [[E, S]],
          14: [[S, Q]],
        } as any
      )[k] as [V2, V2][];
      for (const [p, q] of L) next.set(K(p), [K(q), p]);
    }
  const out: V2[][] = [];
  while (next.size) {
    const l: V2[] = [];
    let k = next.keys().next().value as string;
    for (;;) {
      const n = next.get(k);
      if (!n) break;
      next.delete(k);
      l.push(n[1]);
      k = n[0];
    }
    if (l.length > 5) out.push(l);
  }
  return out;
}

// ---------- fitting ----------
const dist2d = (a: V2, b: V2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const offLine = (p: V2, a: V2, b: V2) => {
  const l = dist2d(a, b) || 1;
  return ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / l;
};
function spread<X>(a: X[], n: number): X[] {
  if (a.length <= n) return a;
  return Array.from({ length: n }, (_, i) => a[Math.round((i * (a.length - 1)) / (n - 1))]);
}
/** Best arc from the first point to the last. Returns its middle point and worst miss. */
function arc(pts: V2[]): { m: V2; err: number } | null {
  const a = pts[0],
    b = pts[pts.length - 1],
    L = dist2d(a, b);
  if (L < 1e-6) return null;
  const q = spread(pts, 40),
    nx = -(b[1] - a[1]) / L,
    ny = (b[0] - a[0]) / L,
    mx = (a[0] + b[0]) / 2,
    my = (a[1] + b[1]) / 2;
  const miss = (s: number) => {
    if (Math.abs(s) < L * 1e-4) return Math.max(...q.map(p => Math.abs(offLine(p, a, b))));
    const r = ((L * L) / 4 + s * s) / (2 * s),
      cx = mx + nx * (s - r),
      cy = my + ny * (s - r);
    let w = 0;
    for (const p of q) w = Math.max(w, Math.abs(Math.hypot(p[0] - cx, p[1] - cy) - Math.abs(r)));
    return w;
  };
  const mid = offLine(pts[pts.length >> 1], a, b);
  let lo = mid - L * 0.3 - Math.abs(mid) * 0.5,
    hi = mid + L * 0.3 + Math.abs(mid) * 0.5;
  for (let i = 0; i < 34; i++) {
    const u = lo + (hi - lo) * 0.382,
      v = lo + (hi - lo) * 0.618;
    if (miss(u) < miss(v)) hi = v;
    else lo = u;
  }
  const s = (lo + hi) / 2;
  return { m: [mx + nx * s, my + ny * s], err: miss(s) };
}
function circle(p: V2[]): { c: V2; r: number; err: number } {
  // least squares
  let mx = 0,
    my = 0;
  for (const q of p) {
    mx += q[0];
    my += q[1];
  }
  mx /= p.length;
  my /= p.length;
  let uu = 0,
    vv = 0,
    uv = 0,
    a = 0,
    b = 0;
  for (const q of p) {
    const u = q[0] - mx,
      v = q[1] - my,
      z = u * u + v * v;
    uu += u * u;
    vv += v * v;
    uv += u * v;
    a += u * z;
    b += v * z;
  }
  const D = 2 * (uu * vv - uv * uv) || 1e-9,
    cx = (a * vv - b * uv) / D,
    cy = (b * uu - a * uv) / D,
    c: V2 = [cx + mx, cy + my];
  let r = 0;
  for (const q of p) r += dist2d(q, c);
  r /= p.length;
  let e = 0;
  for (const q of p) e = Math.max(e, Math.abs(dist2d(q, c) - r));
  return { c, r, err: e };
}
type Piece = { arc: boolean; a: number; b: number; m?: V2 };
/** `tol` is how far, in pixels, the result may stray from the traced points. */
export function fit(raw: V2[], tol: number, closed = true): Entity[] {
  let p: V2[] = [];
  for (const q of raw) if (!p.length || dist2d(p[p.length - 1], q) > 0.45) p.push(q);
  if (closed && p.length > 2 && dist2d(p[0], p[p.length - 1]) < 0.45) p.pop();
  if (p.length < 3) return p.length === 2 ? [{ t: 'line', a: p[0], b: p[1] }] : [];
  let n = p.length;
  if (closed && n > 11) {
    const c = circle(p);
    if (c.err < Math.max(tol * 1.5, c.r * 0.012) && c.r > 1.5) return [{ t: 'circle', c: c.c, r: c.r }];
  }
  // corners: where the direction changes sharply over a short stretch
  const cum = [0];
  for (let i = 1; i < n; i++) cum.push(cum[i - 1] + dist2d(p[i - 1], p[i]));
  const total = cum[n - 1] + (closed ? dist2d(p[n - 1], p[0]) : 0),
    span = Math.max(3.5, Math.min(9, total / 24)),
    get = (i: number) => p[((i % n) + n) % n];
  const walk = (i: number, dir: number): V2 => {
      let s = 0,
        k = i;
      while (s < span) {
        const j = k + dir;
        if (!closed && (j < 0 || j >= n)) break;
        s += dist2d(get(k), get(j));
        k = j;
        if (Math.abs(k - i) > n) break;
      }
      return get(k);
    },
    turn = p.map((q, i) => {
      const a = walk(i, -1),
        b = walk(i, 1),
        u = Math.atan2(q[1] - a[1], q[0] - a[0]),
        v = Math.atan2(b[1] - q[1], b[0] - q[0]);
      if (dist2d(a, q) < 1 || dist2d(b, q) < 1) return 0;
      return Math.abs(((v - u + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
    });
  let corners: number[] = [];
  const gap = (i: number, j: number) => {
    const s = Math.abs((cum[j] ?? 0) - cum[i]);
    return closed ? Math.min(s, total - s) : s;
  };
  for (const i of turn
    .map((_, i) => i)
    .filter(i => turn[i] > 0.62)
    .sort((a, b) => turn[b] - turn[a]))
    if (corners.every(c => gap(c, i) > span * 0.95)) corners.push(i);
  corners.sort((a, b) => a - b);
  if (closed) {
    const s = corners.length ? corners[0] : turn.indexOf(Math.max(...turn));
    p = [...p.slice(s), ...p.slice(0, s)];
    corners = corners.map(c => c - s);
    p.push(p[0]);
    n = p.length;
    if (!corners.length) corners = [0];
    corners.push(n - 1);
  } else corners = [...new Set([0, ...corners, n - 1])];
  const realStart = corners.length > 2 || !closed || turn.some(t => t > 0.62);
  const turn0 = (i: number) => (i === n - 1 || i === 0 ? realStart && !loose.has(0) : sharp.has(i));
  const loose = new Set<number>();
  const out: Piece[] = [];
  for (let c = 0; c + 1 < corners.length; c++) {
    let a = corners[c];
    const end = corners[c + 1],
      fence = (i: number) => i - a < 4 || end - i < 3;
    void fence;
    const lineOK = (b: number) => {
        const q = spread(p.slice(a, b + 1), 60);
        return q.every((x, i) => {
          const near = Math.min(i, q.length - 1 - i) < 2 ? 1.7 : 1;
          return Math.abs(offLine(x, p[a], p[b])) < tol * near;
        });
      },
      arcOf = (b: number) => (b - a < 4 ? null : arc(p.slice(a, b + 1))),
      reach = (ok: (b: number) => boolean) => {
        let lo = a + 1,
          step = 4;
        while (lo + step <= end && ok(lo + step)) {
          lo += step;
          step *= 2;
        }
        if (lo + step > end && ok(end)) return end;
        let hi = Math.min(end, lo + step);
        while (hi - lo > 1) {
          const m = (lo + hi) >> 1;
          ok(m) ? (lo = m) : (hi = m);
        }
        return lo;
      };
    // a barely bent arc is nearly always a straight side with a wobble, so those are called lines
    while (a < end) {
      const L = reach(lineOK),
        A = reach(b => {
          const q = arcOf(b);
          return !!q && q.err < tol * 1.1;
        });
      let b: number,
        isArc = A - a > (L - a) * 1.25 + 3;
      b = isArc ? A : L;
      if (end - b < 4 && end !== b) {
        b = end;
      }
      let q = isArc ? arcOf(b) : null;
      if (q) {
        const bow = Math.abs(offLine(q.m, p[a], p[b])),
          L0 = dist2d(p[a], p[b]);
        if (bow < tol * 0.6 || (bow < L0 * 0.028 && bow < tol * 3.2)) {
          isArc = false;
          q = null;
          b = Math.max(
            L,
            spread(p.slice(a, b + 1), 60).every(z => Math.abs(offLine(z, p[a], p[b])) < tol * 2.4) ? b : 0,
          );
        }
      }
      out.push(isArc && q ? { arc: true, a, b, m: q.m } : { arc: false, a, b });
      a = b;
    }
  }
  // join neighbours that were really one line or one arc, including across the point where tracing happened to start
  const wrap = closed && raw.length > 11,
    sharp = new Set(corners),
    run = (x: Piece, y: Piece) => [...p.slice(x.a, x.b + 1), ...p.slice(y.a + 1, y.b + 1)];
  for (let again = true, g = 0; again && g < 60 && out.length > 2; g++) {
    again = false;
    for (let i = 0; i < out.length - (closed ? 0 : 1); i++) {
      const j = (i + 1) % out.length,
        A = out[i],
        B = out[j];
      if (out.length < 3) continue;
      const way = (x: Piece) => Math.atan2(p[x.b][1] - p[x.a][1], p[x.b][0] - p[x.a][0]),
        bend = Math.abs(((way(B) - way(A) + Math.PI * 3) % (Math.PI * 2)) - Math.PI),
        inline = !A.arc && !B.arc && bend < 0.06;
      if (turn0(A.b) && !inline) continue;
      const q = run(A, B),
        s = spread(q, 80),
        flat = s.every(z => Math.abs(offLine(z, q[0], q[q.length - 1])) < tol * (inline ? 2.6 : 1.2)),
        r = flat ? null : A.arc || B.arc ? arc(q) : null;
      if (
        !flat &&
        !(
          r &&
          r.err < tol * 1.45 &&
          Math.abs(offLine(r.m, q[0], q[q.length - 1])) > dist2d(q[0], q[q.length - 1]) * 0.028
        )
      )
        continue;
      const np: Piece = { arc: !flat, a: 0, b: 0, m: r?.m };
      if (j === 0) {
        const cut = B.b,
          body = p.slice(0, n - 1);
        p = [...body.slice(cut), ...body.slice(0, cut), body[cut]];
        n = p.length;
        const sh = (k: number) => k - cut;
        out.shift();
        for (const z of out) {
          z.a = sh(z.a);
          z.b = sh(z.b);
        }
        np.a = out[out.length - 1].a;
        np.b = n - 1;
        out[out.length - 1] = np;
        const moved = [...sharp].map(k => (k <= cut ? k - cut + body.length : k - cut));
        sharp.clear();
        moved.forEach(k => sharp.add(k));
        sharp.add(0);
        if (!realStart) sharp.delete(0);
      } else {
        np.a = A.a;
        np.b = B.b;
        out.splice(i, 2, np);
      }
      again = true;
      break;
    }
  }
  void wrap;
  // straight sides get their true line (best fit through the middle of the run); where two meet, use the exact crossing
  const best = (x: Piece): { o: V2; u: V2 } => {
    const t = Math.floor((x.b - x.a) * 0.12),
      q = p.slice(x.a + t, x.b + 1 - t),
      k = q.length || 1;
    let mx = 0,
      my = 0;
    for (const z of q) {
      mx += z[0];
      my += z[1];
    }
    mx /= k;
    my /= k;
    let xx = 0,
      xy = 0,
      yy = 0;
    for (const z of q) {
      const u = z[0] - mx,
        v = z[1] - my;
      xx += u * u;
      xy += u * v;
      yy += v * v;
    }
    const th = 0.5 * Math.atan2(2 * xy, xx - yy);
    return { o: [mx, my], u: [Math.cos(th), Math.sin(th)] };
  };
  const vert = new Map<number, V2>(),
    key = (i: number) => (closed && i === n - 1 ? 0 : i);
  for (let i = 0; i < out.length; i++) {
    const A = out[i],
      B = out[(i + 1) % out.length];
    if (!closed && i === out.length - 1) break;
    const at = key(A.b),
      P = p[A.b];
    if (A.arc && B.arc) continue;
    const la = !A.arc && A.b - A.a > 5 ? best(A) : null,
      lb = !B.arc && B.b - B.a > 5 ? best(B) : null;
    if (la && lb) {
      const D = la.u[0] * lb.u[1] - la.u[1] * lb.u[0];
      if (Math.abs(D) > 0.12) {
        const t = ((lb.o[0] - la.o[0]) * lb.u[1] - (lb.o[1] - la.o[1]) * lb.u[0]) / D,
          X: V2 = [la.o[0] + la.u[0] * t, la.o[1] + la.u[1] * t];
        if (dist2d(X, P) < Math.max(6, tol * 5)) {
          vert.set(at, X);
          continue;
        }
      }
    }
    const l = la || lb;
    if (l) {
      const t = (P[0] - l.o[0]) * l.u[0] + (P[1] - l.o[1]) * l.u[1],
        X: V2 = [l.o[0] + l.u[0] * t, l.o[1] + l.u[1] * t];
      if (dist2d(X, P) < tol * 2) vert.set(at, X);
    }
  }
  const V = (i: number) => vert.get(key(i)) ?? p[i];
  return out
    .filter(x => dist2d(V(x.a), V(x.b)) > 0.3)
    .map((x): Entity => {
      if (!x.arc) return { t: 'line', a: V(x.a), b: V(x.b) };
      const q = arc([V(x.a), ...p.slice(x.a + 1, x.b), V(x.b)])!;
      return arcFrom3(V(x.a), q.m, V(x.b))
        ? { t: 'arc', a: V(x.a), m: q.m, b: V(x.b) }
        : { t: 'line', a: V(x.a), b: V(x.b) };
    });
}

// ---------- camera tilt ----------
/** 3x3 matrix taking each of four points to its partner. */
export function homography(from: V2[], to: V2[]): number[] {
  const A: number[][] = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = from[i],
      [u, v] = to[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  }
  for (let c = 0; c < 8; c++) {
    let p = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    if (Math.abs(A[c][c]) < 1e-10)
      throw new Error("Those four corners don't make a sheet. Try again, one click per corner.");
    for (let r = 0; r < 8; r++)
      if (r !== c) {
        const k = A[r][c] / A[c][c];
        for (let j = c; j < 9; j++) A[r][j] -= k * A[c][j];
      }
  }
  return [...A.map((r, i) => r[8] / r[i]), 1];
}
/** A point through a perspective correction (a 3x3 homography H). */
export const through = (H: number[], [x, y]: V2): V2 => {
  const w = H[6] * x + H[7] * y + H[8];
  return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w];
};
/** Re-photograph the picture from straight above. `size` is the real sheet; returns the new picture and its scale. */
export function flatten(p: Pixels, corners: V2[], size: V2, max = 1300): { pixels: Pixels; mmPerPx: number } {
  const c = corners.reduce((s, q) => [s[0] + q[0] / 4, s[1] + q[1] / 4], [0, 0]),
    o = [...corners].sort((a, b) => Math.atan2(a[1] - c[1], a[0] - c[0]) - Math.atan2(b[1] - c[1], b[0] - c[0])); // clockwise on screen, from top left
  const wide = dist2d(o[0], o[1]) + dist2d(o[2], o[3]) >= dist2d(o[1], o[2]) + dist2d(o[3], o[0]),
    L = Math.max(...size),
    S = Math.min(...size),
    [W, H] = wide ? [L, S] : [S, L],
    m = homography(o, [
      [0, 0],
      [W, 0],
      [W, H],
      [0, H],
    ]);
  const pad = 0.3,
    x0 = -W * pad,
    y0 = -H * pad,
    fw = W * (1 + 2 * pad),
    fh = H * (1 + 2 * pad),
    k = Math.max(fw, fh) / max,
    nw = Math.round(fw / k),
    nh = Math.round(fh / k),
    back = homography(
      [
        [0, 0],
        [W, 0],
        [W, H],
        [0, H],
      ],
      o,
    ),
    out = new Uint8ClampedArray(nw * nh * 4);
  void m;
  for (let y = 0; y < nh; y++)
    for (let x = 0; x < nw; x++) {
      const X = x0 + (x + 0.5) * k,
        Y = y0 + (y + 0.5) * k,
        i = (y * nw + x) * 4,
        w = back[6] * X + back[7] * Y + back[8];
      if (w <= 0) continue;
      const [u, v] = through(back, [X, Y]),
        a = Math.floor(u - 0.5),
        b = Math.floor(v - 0.5),
        s = u - 0.5 - a,
        t = v - 0.5 - b;
      if (a < 0 || b < 0 || a >= p.width - 1 || b >= p.height - 1) continue;
      const j = (b * p.width + a) * 4,
        r = p.width * 4;
      for (let q = 0; q < 4; q++)
        out[i + q] =
          (p.data[j + q] * (1 - s) + p.data[j + 4 + q] * s) * (1 - t) +
          (p.data[j + r + q] * (1 - s) + p.data[j + r + 4 + q] * s) * t;
    }
  return { pixels: { data: out, width: nw, height: nh }, mmPerPx: k };
}
