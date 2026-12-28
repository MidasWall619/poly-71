// Finding the mat's markers in a photo.
// 1. Dark against its surroundings (a threshold that follows the local brightness), 2. joined into blobs,
// 3. each blob's outline traced and simplified: a marker's outline has four corners, 4. each side pinned to the
// edge to a fraction of a pixel (the brightest change across it), corners where the sides meet, 5. the 6 × 6 cells
// read; the pattern says which marker it is and which way round.
import { integral, sample, toGray, type Gray, type RGBA } from './image';
import { whichCode } from './mat';

export interface Found {
  /** Which marker on the mat. */
  id: number;
  /** Its corners in the photo (pixels), in the mat's order: top-left, top-right, bottom-right, bottom-left. */
  corners: [number, number][];
}

/** Every marker found in a photo. */
export function findMarkers(im: RGBA | Gray): Found[] {
  const g = 'v' in im ? im : toGray(im),
    { w, h } = g,
    S = integral(g),
    W = w + 1,
    r = Math.max(7, Math.round(Math.min(w, h) / 40)),
    dark = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r),
      y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r),
        x1 = Math.min(w, x + r + 1),
        mean = (S[y1 * W + x1] - S[y0 * W + x1] - S[y1 * W + x0] + S[y0 * W + x0]) / ((x1 - x0) * (y1 - y0));
      dark[y * w + x] = g.v[y * w + x] < mean - 8 ? 1 : 0;
    }
  }
  // blobs of dark pixels (touching sideways or corner to corner)
  const label = new Int32Array(w * h).fill(-1),
    blobs: { x0: number; y0: number; x1: number; y1: number; n: number; start: number }[] = [],
    stack: number[] = [];
  for (let i = 0; i < w * h; i++) {
    if (!dark[i] || label[i] >= 0) continue;
    const id = blobs.length,
      b = { x0: w, y0: h, x1: 0, y1: 0, n: 0, start: i };
    label[i] = id;
    stack.push(i);
    while (stack.length) {
      const p = stack.pop()!,
        x = p % w,
        y = (p - x) / w;
      b.n++;
      if (x < b.x0) b.x0 = x;
      if (x > b.x1) b.x1 = x;
      if (y < b.y0) b.y0 = y;
      if (y > b.y1) b.y1 = y;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const X = x + dx,
            Y = y + dy;
          if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
          const q = Y * w + X;
          if (dark[q] && label[q] < 0) {
            label[q] = id;
            stack.push(q);
          }
        }
    }
    blobs.push(b);
  }
  const out: Found[] = [];
  for (let id = 0; id < blobs.length; id++) {
    const b = blobs[id],
      bw = b.x1 - b.x0 + 1,
      bh = b.y1 - b.y0 + 1;
    if (b.n < 40 || bw < 10 || bh < 10 || bw > w / 3 || bh > h / 3) continue;
    if (b.x0 <= 1 || b.y0 <= 1 || b.x1 >= w - 2 || b.y1 >= h - 2) continue;
    const ring = hullOf(label, w, id, b);
    if (ring.length < 4) continue;
    const quad = corners4(ring);
    if (!quad) continue;
    const sharp = refine(g, quad);
    if (!sharp) continue;
    const m = read(g, sharp);
    if (!m) continue;
    // the corner we called top-left is the mat's corner number `turns`
    const ordered = [0, 1, 2, 3].map(k => sharp[(k - m.turns + 4) % 4]);
    out.push({ id: m.id, corners: ordered });
  }
  // a marker found twice (a blob split in two) keeps its larger find
  const best = new Map<number, Found>();
  const area = (c: [number, number][]) =>
    Math.abs(c.reduce((a, p, i) => a + p[0] * c[(i + 1) % 4][1] - c[(i + 1) % 4][0] * p[1], 0)) / 2;
  for (const f of out) if (!best.has(f.id) || area(f.corners) > area(best.get(f.id)!.corners)) best.set(f.id, f);
  return [...best.values()];
}

/** The blob's outline, pulled tight round it (its convex hull): a marker is a square, so this is its square. */
function hullOf(
  label: Int32Array,
  w: number,
  id: number,
  b: { x0: number; y0: number; x1: number; y1: number },
): [number, number][] {
  // the leftmost and rightmost pixel of each row are enough to find the hull
  const pts: [number, number][] = [];
  for (let y = b.y0; y <= b.y1; y++) {
    let lo = -1,
      hi = -1;
    for (let x = b.x0; x <= b.x1; x++)
      if (label[y * w + x] === id) {
        if (lo < 0) lo = x;
        hi = x;
      }
    if (lo >= 0) pts.push([lo - 0.5, y], [hi + 0.5, y]);
  }
  pts.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const cross = (o: [number, number], a: [number, number], c: [number, number]) =>
    (a[0] - o[0]) * (c[1] - o[1]) - (a[1] - o[1]) * (c[0] - o[0]);
  const lower: [number, number][] = [],
    upper: [number, number][] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}
/** Four corners of a closed outline, if it is a four-sided shape (Douglas–Peucker, then checks). */
function corners4(p: [number, number][]): [number, number][] | null {
  // the two points farthest apart start the split
  let a = 0,
    bd = 0;
  for (let i = 0; i < p.length; i++) {
    const d = (p[i][0] - p[0][0]) ** 2 + (p[i][1] - p[0][1]) ** 2;
    if (d > bd) [bd, a] = [d, i];
  }
  let b = 0;
  bd = 0;
  for (let i = 0; i < p.length; i++) {
    const d = (p[i][0] - p[a][0]) ** 2 + (p[i][1] - p[a][1]) ** 2;
    if (d > bd) [bd, b] = [d, i];
  }
  const per = p.length,
    perimeter = p.reduce((s, v, i) => s + Math.hypot(p[(i + 1) % per][0] - v[0], p[(i + 1) % per][1] - v[1]), 0),
    eps = Math.max(1.5, 0.03 * perimeter);
  const keep = new Set<number>([a, b]);
  const dp = (i: number, j: number) => {
    // the indices from i to j going round
    const n = (j - i + per) % per;
    if (n < 2) return;
    const A = p[i],
      B = p[j],
      L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
    let far = -1,
      fd = 0;
    for (let k = 1; k < n; k++) {
      const q = p[(i + k) % per],
        d = Math.abs((B[0] - A[0]) * (A[1] - q[1]) - (A[0] - q[0]) * (B[1] - A[1])) / L;
      if (d > fd) [fd, far] = [d, (i + k) % per];
    }
    if (fd > eps) {
      keep.add(far);
      dp(i, far);
      dp(far, j);
    }
  };
  dp(a, b);
  dp(b, a);
  if (keep.size !== 4) return null;
  const idx = [...keep].sort((x, y) => x - y),
    q = idx.map(i => p[i]);
  // convex, and no side much shorter than the others
  const side = q.map((v, i) => Math.hypot(q[(i + 1) % 4][0] - v[0], q[(i + 1) % 4][1] - v[1]));
  if (Math.min(...side) < 0.25 * Math.max(...side) || Math.min(...side) < 6) return null;
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const o = q[i],
      u = q[(i + 1) % 4],
      v = q[(i + 2) % 4],
      c = (u[0] - o[0]) * (v[1] - u[1]) - (u[1] - o[1]) * (v[0] - u[0]);
    if (sign && Math.sign(c) !== sign) return null;
    sign = Math.sign(c);
  }
  // clockwise as seen (y down): positive area
  const area = q.reduce((s, v, i) => s + v[0] * q[(i + 1) % 4][1] - q[(i + 1) % 4][0] * v[1], 0);
  return area > 0 ? q : [q[0], q[3], q[2], q[1]];
}
/**
 * Pins each side to the photo's edge: along each side, the place across it where brightness changes fastest (to a
 * fraction of a pixel); a straight line through those; corners where neighbouring lines cross.
 */
function refine(g: Gray, q: [number, number][]): [number, number][] | null {
  const lines: { p: [number, number]; d: [number, number] }[] = [];
  for (let s = 0; s < 4; s++) {
    const A = q[s],
      B = q[(s + 1) % 4],
      L = Math.hypot(B[0] - A[0], B[1] - A[1]),
      t: [number, number] = [(B[0] - A[0]) / L, (B[1] - A[1]) / L],
      n: [number, number] = [t[1], -t[0]], // outward for a clockwise outline (y down)
      pts: [number, number][] = [],
      reach = Math.max(2, Math.min(5, L / 8));
    const steps = Math.max(8, Math.min(40, Math.round(L / 2)));
    for (let i = 1; i < steps; i++) {
      const f = 0.12 + (0.76 * i) / steps,
        c: [number, number] = [A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f];
      // brightness change across the side, every quarter pixel; the edge is where it peaks
      let best = -Infinity,
        bk = 0;
      const val: number[] = [];
      for (let k = -reach * 4; k <= reach * 4; k++) {
        const o = k / 4,
          d =
            sample(g, c[0] + n[0] * (o + 0.5), c[1] + n[1] * (o + 0.5)) -
            sample(g, c[0] + n[0] * (o - 0.5), c[1] + n[1] * (o - 0.5));
        val.push(d);
        if (d > best) [best, bk] = [d, val.length - 1];
      }
      if (best < 12 || bk === 0 || bk === val.length - 1) continue;
      const y0 = val[bk - 1],
        y1 = val[bk],
        y2 = val[bk + 1],
        den = y0 - 2 * y1 + y2,
        sub = den < 0 ? (0.5 * (y0 - y2)) / den : 0,
        o = (bk + sub) / 4 - reach;
      pts.push([c[0] + n[0] * o, c[1] + n[1] * o]);
    }
    if (pts.length < 4) return null;
    // the straight line nearest all the points (principal direction)
    const mx = pts.reduce((a, p) => a + p[0], 0) / pts.length,
      my = pts.reduce((a, p) => a + p[1], 0) / pts.length;
    let sxx = 0,
      sxy = 0,
      syy = 0;
    for (const p of pts) {
      sxx += (p[0] - mx) ** 2;
      sxy += (p[0] - mx) * (p[1] - my);
      syy += (p[1] - my) ** 2;
    }
    const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy);
    lines.push({ p: [mx, my], d: [Math.cos(ang), Math.sin(ang)] });
  }
  const out: [number, number][] = [];
  for (let s = 0; s < 4; s++) {
    const a = lines[(s + 3) % 4],
      b = lines[s],
      den = a.d[0] * b.d[1] - a.d[1] * b.d[0];
    if (Math.abs(den) < 1e-6) return null;
    const t = ((b.p[0] - a.p[0]) * b.d[1] - (b.p[1] - a.p[1]) * b.d[0]) / den,
      c: [number, number] = [a.p[0] + a.d[0] * t, a.p[1] + a.d[1] * t];
    if (Math.hypot(c[0] - q[s][0], c[1] - q[s][1]) > 4) return null; // a refined corner far from the rough one: not a clean square
    out.push(c);
  }
  return out;
}
/** Reads the 6 × 6 cells inside a found square: its marker and turn, or null if it isn't one of the mat's. */
function read(g: Gray, q: [number, number][]): { id: number; turns: number } | null {
  // the point at (u, v) across the square (0 to 1 each way), by the homography of the unit square to the corners
  const H = squareTo(q);
  if (!H) return null;
  const at = (u: number, v: number) => {
    const z = H[6] * u + H[7] * v + 1;
    return [(H[0] * u + H[1] * v + H[2]) / z, (H[3] * u + H[4] * v + H[5]) / z];
  };
  const cell: number[] = [];
  for (let r = 0; r < 6; r++)
    for (let c = 0; c < 6; c++) {
      let s = 0;
      for (let j = 0; j < 3; j++)
        for (let i = 0; i < 3; i++) {
          const [x, y] = at((c + 0.3 + 0.2 * i) / 6, (r + 0.3 + 0.2 * j) / 6);
          s += sample(g, x, y);
        }
      cell.push(s / 9);
    }
  const lo = Math.min(...cell),
    hi = Math.max(...cell);
  if (hi - lo < 40) return null;
  const t = (lo + hi) / 2;
  let border = 0;
  for (let r = 0; r < 6; r++)
    for (let c = 0; c < 6; c++) if ((r === 0 || c === 0 || r === 5 || c === 5) && cell[r * 6 + c] > t) border++;
  if (border > 1) return null;
  let code = 0;
  for (let r = 1; r <= 4; r++)
    for (let c = 1; c <= 4; c++) if (cell[r * 6 + c] < t) code |= 1 << (15 - ((r - 1) * 4 + (c - 1)));
  const m = whichCode(code);
  return m ? { id: m.id, turns: m.turns } : null;
}
/** The homography taking the unit square's corners (0,0) (1,0) (1,1) (0,1) to q (8 numbers; the last is 1). */
export function squareTo(q: [number, number][]): number[] | null {
  const [p0, p1, p2, p3] = q,
    dx1 = p1[0] - p2[0],
    dx2 = p3[0] - p2[0],
    sx = p0[0] - p1[0] + p2[0] - p3[0],
    dy1 = p1[1] - p2[1],
    dy2 = p3[1] - p2[1],
    sy = p0[1] - p1[1] + p2[1] - p3[1],
    den = dx1 * dy2 - dx2 * dy1;
  if (Math.abs(den) < 1e-12) return null;
  const g = (sx * dy2 - dx2 * sy) / den,
    hh = (dx1 * sy - sx * dy1) / den;
  return [
    p1[0] - p0[0] + g * p1[0],
    p3[0] - p0[0] + hh * p3[0],
    p0[0],
    p1[1] - p0[1] + g * p1[1],
    p3[1] - p0[1] + hh * p3[1],
    p0[1],
    g,
    hh,
  ];
}
