// Points that can be found again in another photo of the same object (for photos taken without the mat).
// Corners are found where a ring of 16 pixels round a pixel is mostly brighter or darker than it (FAST), ranked by
// how corner-like they are (Harris), spread over the photo, given a direction from where their brightness leans,
// and described by 256 brightness comparisons in a pattern turned to that direction (ORB). Two points match if
// their descriptions differ in few comparisons and no other point comes close.
import type { Gray } from './image';

export interface Features {
  /** x, y of each point (pixels). */
  xy: Float32Array;
  /** 128 numbers of description each (unit length). */
  desc: Float32Array;
  n: number;
}

const RING = [
  [0, -3],
  [1, -3],
  [2, -2],
  [3, -1],
  [3, 0],
  [3, 1],
  [2, 2],
  [1, 3],
  [0, 3],
  [-1, 3],
  [-2, 2],
  [-3, 1],
  [-3, 0],
  [-3, -1],
  [-2, -2],
  [-1, -3],
];
// the comparison pattern: 256 pairs of points in a 31 × 31 patch, scattered round the middle (fixed, so every photo
// is described the same way)
const PAIRS: Int8Array = (() => {
  let s = 0x9e3779b9;
  const rnd = () => {
    s = (s ^ (s << 13)) >>> 0;
    s = (s ^ (s >>> 17)) >>> 0;
    s = (s ^ (s << 5)) >>> 0;
    return s / 4294967296;
  };
  const g = () => {
    // a normally spread number, kept within the patch
    for (;;) {
      const v = Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd()) * (31 / 5);
      if (Math.abs(v) <= 13) return Math.round(v);
    }
  };
  const p = new Int8Array(256 * 4);
  for (let i = 0; i < 256; i++) {
    p[i * 4] = g();
    p[i * 4 + 1] = g();
    p[i * 4 + 2] = g();
    p[i * 4 + 3] = g();
  }
  return p;
})();

/** A blurred copy (Gaussian, sigma s), for describing points without pixel noise. */
export function blur(g: Gray, s: number): Gray {
  const r = Math.ceil(s * 3),
    k = new Float32Array(2 * r + 1);
  let sum = 0;
  for (let i = -r; i <= r; i++) sum += k[i + r] = Math.exp((-i * i) / (2 * s * s));
  for (let i = 0; i < k.length; i++) k[i] /= sum;
  const { w, h } = g,
    t = new Float32Array(w * h),
    o = new Float32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let a = 0;
      for (let i = -r; i <= r; i++) a += k[i + r] * g.v[y * w + Math.min(w - 1, Math.max(0, x + i))];
      t[y * w + x] = a;
    }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let a = 0;
      for (let i = -r; i <= r; i++) a += k[i + r] * t[Math.min(h - 1, Math.max(0, y + i)) * w + x];
      o[y * w + x] = a;
    }
  return { w, h, v: o };
}

/**
 * Up to `max` points, spread over the photo, only where `allow` says (the object and a little round it), if given.
 * Found at full size and at half size too, so a spot seen nearer in one photo and farther in another still matches.
 */
export function features(g: Gray, max = 2000, allow?: Uint8Array): Features {
  const a = detect(g, Math.round(max * 0.65), allow),
    small = half(g),
    smallAllow = allow && halfMask(allow, g.w, g.h),
    b = detect(small, max - a.n, smallAllow);
  // half-size pixel i covers full-size pixels 2i and 2i + 1: its centre is at 2i + 0.5
  const xy = new Float32Array((a.n + b.n) * 2),
    desc = new Float32Array((a.n + b.n) * 128);
  xy.set(a.xy);
  desc.set(a.desc);
  for (let i = 0; i < b.n * 2; i++) xy[a.n * 2 + i] = b.xy[i] * 2 + 0.5;
  desc.set(b.desc, a.n * 128);
  return { xy, desc, n: a.n + b.n };
}
/** Local contrast evened out: each pixel against the mean and spread of the pixels round it. */
function even(g: Gray): Gray {
  const { w, h } = g,
    r = 12,
    W = w + 1,
    S = new Float64Array(W * (h + 1)),
    S2 = new Float64Array(W * (h + 1));
  for (let y = 0; y < h; y++) {
    let a = 0,
      b = 0;
    for (let x = 0; x < w; x++) {
      const p = g.v[y * w + x];
      a += p;
      b += p * p;
      S[(y + 1) * W + x + 1] = S[y * W + x + 1] + a;
      S2[(y + 1) * W + x + 1] = S2[y * W + x + 1] + b;
    }
  }
  const v = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r),
      y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r),
        x1 = Math.min(w, x + r + 1),
        n = (x1 - x0) * (y1 - y0),
        m = (S[y1 * W + x1] - S[y0 * W + x1] - S[y1 * W + x0] + S[y0 * W + x0]) / n,
        m2 = (S2[y1 * W + x1] - S2[y0 * W + x1] - S2[y1 * W + x0] + S2[y0 * W + x0]) / n,
        sd = Math.sqrt(Math.max(0, m2 - m * m));
      v[y * w + x] = 128 + (40 * (g.v[y * w + x] - m)) / (sd + 6);
    }
  }
  return { w, h, v };
}
const half = (g: Gray): Gray => {
  const w = g.w >> 1,
    h = g.h >> 1,
    v = new Float32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const o = 2 * y * g.w + 2 * x;
      v[y * w + x] = (g.v[o] + g.v[o + 1] + g.v[o + g.w] + g.v[o + g.w + 1]) / 4;
    }
  return { w, h, v };
};
const halfMask = (m: Uint8Array, W: number, H: number) => {
  const w = W >> 1,
    h = H >> 1,
    o = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = 2 * y * W + 2 * x;
      o[y * w + x] = m[i] | m[i + 1] | m[i + W] | m[i + W + 1];
    }
  return o;
};
/** Points at one size of the photo. */
function detect(g0: Gray, max: number, allow?: Uint8Array): Features {
  // corners are looked for in a copy with the local contrast evened out, so a surface in shade is searched as
  // keenly as one in the light (the description itself is made from the photo as it is)
  const g = even(g0),
    { w, h, v } = g,
    B = 20; // keep clear of the edge: the turned description reaches 19 pixels out
  const fast = (T: number) => {
    const found: number[] = [];
    for (let y = B; y < h - B; y++)
      for (let x = B; x < w - B; x++) {
        if (allow && !allow[y * w + x]) continue;
        const c = v[y * w + x];
        // quick look at four of the ring first
        let br = 0,
          dk = 0;
        for (const q of [0, 4, 8, 12]) {
          const p = v[(y + RING[q][1]) * w + x + RING[q][0]];
          if (p > c + T) br++;
          else if (p < c - T) dk++;
        }
        if (br < 3 && dk < 3) continue;
        // nine in a row round the ring, all brighter or all darker
        let run = 0,
          best = 0,
          sign = 0;
        for (let k = 0; k < 25; k++) {
          const q = RING[k % 16],
            p = v[(y + q[1]) * w + x + q[0]],
            s = p > c + T ? 1 : p < c - T ? -1 : 0;
          if (s && s === sign) run++;
          else run = s ? 1 : 0;
          sign = s;
          if (run > best) best = run;
        }
        if (best >= 9) found.push(y * w + x);
      }
    return found;
  };
  // a moderate bar; a plainer surface gets one lower step (lower still picks up mostly noise)
  let cand = fast(7);
  if (cand.length < max / 3) cand = fast(5);
  // how corner-like each is (Harris, from the brightness slopes round it)
  const score = new Float32Array(cand.length);
  cand.forEach((p, i) => {
    const x = p % w,
      y = (p - x) / w;
    let a = 0,
      b = 0,
      c = 0;
    for (let dy = -3; dy <= 3; dy++)
      for (let dx = -3; dx <= 3; dx++) {
        const o = (y + dy) * w + x + dx,
          gx = v[o + 1] - v[o - 1],
          gy = v[o + w] - v[o - w];
        a += gx * gx;
        b += gx * gy;
        c += gy * gy;
      }
    score[i] = a * c - b * b - 0.04 * (a + c) * (a + c);
  });
  // strongest in its own 5 × 5 neighbourhood only
  const at = new Map<number, number>();
  cand.forEach((p, i) => at.set(p, score[i]));
  const keep: number[] = [];
  cand.forEach((p, i) => {
    const x = p % w,
      y = (p - x) / w;
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        if (!dx && !dy) continue;
        const s = at.get((y + dy) * w + x + dx);
        if (s !== undefined && (s > score[i] || (s === score[i] && (dy < 0 || (dy === 0 && dx < 0))))) return;
      }
    if (score[i] > 0) keep.push(i);
  });
  // spread out: the best in each patch of a grid first, then the rest by strength
  const gx = 24,
    gy = Math.max(1, Math.round((24 * h) / w)),
    per = Math.ceil((max / (gx * gy)) * 1.5),
    buckets = new Map<number, number[]>();
  keep.sort((a, b) => score[b] - score[a]);
  const chosen: number[] = [];
  for (const i of keep) {
    const p = cand[i],
      x = p % w,
      y = (p - x) / w,
      key = Math.floor((y / h) * gy) * gx + Math.floor((x / w) * gx),
      l = buckets.get(key) ?? [];
    if (l.length >= per) continue;
    l.push(i);
    buckets.set(key, l);
    chosen.push(i);
    if (chosen.length >= max) break;
  }
  // describe each (as SIFT does): its main slope direction, then how the slopes round it point, in 4 × 4 patches
  // of 8 directions each, all turned to that main direction
  const sm = blur(g0, 1.2),
    n = chosen.length,
    xy = new Float32Array(n * 2),
    desc = new Float32Array(n * 128),
    W = w,
    gxa = new Float32Array(w * h),
    gya = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const o = y * W + x;
      gxa[o] = sm.v[o + 1] - sm.v[o - 1];
      gya[o] = sm.v[o + W] - sm.v[o - W];
    }
  const R = 12; // half the described patch, pixels
  chosen.forEach((i, k) => {
    const p = cand[i],
      x = p % w,
      y = (p - x) / w;
    // to a fraction of a pixel: the top of a parabola through the corner score and its neighbours each way
    const H = (px: number, py: number) => {
      let a = 0,
        b = 0,
        c = 0;
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++) {
          const o = (py + dy) * W + px + dx;
          a += gxa[o] * gxa[o];
          b += gxa[o] * gya[o];
          c += gya[o] * gya[o];
        }
      return a * c - b * b - 0.04 * (a + c) * (a + c);
    };
    const h0 = H(x, y),
      peak = (m: number, p: number) => {
        const d = m - 2 * h0 + p;
        return d < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (m - p)) / d)) : 0;
      };
    xy[k * 2] = x + peak(H(x - 1, y), H(x + 1, y));
    xy[k * 2 + 1] = y + peak(H(x, y - 1), H(x, y + 1));
    // the main direction: the peak of a 36-way histogram of slope directions nearby
    const hist = new Float32Array(36);
    for (let dy = -8; dy <= 8; dy++)
      for (let dx = -8; dx <= 8; dx++) {
        if (dx * dx + dy * dy > 64) continue;
        const o = (y + dy) * W + x + dx,
          m = Math.hypot(gxa[o], gya[o]) * Math.exp(-(dx * dx + dy * dy) / 32),
          b = Math.floor(((Math.atan2(gya[o], gxa[o]) + Math.PI) / (2 * Math.PI)) * 36) % 36;
        hist[b] += m;
      }
    let hb = 0;
    for (let b = 1; b < 36; b++) if (hist[b] > hist[hb]) hb = b;
    const a = ((hb + 0.5) / 36) * 2 * Math.PI - Math.PI,
      cs = Math.cos(a),
      sn = Math.sin(a),
      d = new Float32Array(128);
    for (let v2 = -R; v2 < R; v2++)
      for (let u2 = -R; u2 < R; u2++) {
        // (u2, v2) in the turned frame → the photo
        const px = x + cs * (u2 + 0.5) - sn * (v2 + 0.5),
          py = y + sn * (u2 + 0.5) + cs * (v2 + 0.5),
          ix = Math.round(px),
          iy = Math.round(py),
          o = iy * W + ix,
          gx0 = gxa[o],
          gy0 = gya[o],
          m = Math.hypot(gx0, gy0) * Math.exp(-((u2 + 0.5) ** 2 + (v2 + 0.5) ** 2) / (2 * R * R * 0.5)),
          ang = Math.atan2(gy0, gx0) - a,
          bin = ((Math.floor(((ang / (2 * Math.PI)) * 8 + 16) % 8) % 8) + 8) % 8,
          cx = Math.min(3, Math.floor(((u2 + R) / (2 * R)) * 4)),
          cy = Math.min(3, Math.floor(((v2 + R) / (2 * R)) * 4));
        d[(cy * 4 + cx) * 8 + bin] += m;
      }
    let L = 0;
    for (let q = 0; q < 128; q++) L += d[q] * d[q];
    L = Math.sqrt(L) || 1;
    let L2 = 0;
    for (let q = 0; q < 128; q++) {
      d[q] = Math.min(0.2, d[q] / L);
      L2 += d[q] * d[q];
    }
    L2 = Math.sqrt(L2) || 1;
    for (let q = 0; q < 128; q++) desc[k * 128 + q] = d[q] / L2;
  });
  return { xy, desc, n };
}

/**
 * Pairs of points that describe the same spot in two photos: each other's nearest, clearly nearer than the next
 * best. Pairs (index in a, index in b).
 */
export function match(a: Features, b: Features, ratio = 0.8): [number, number][] {
  const best = (from: Features, to: Features) => {
    const out = new Int32Array(from.n).fill(-1),
      r2 = ratio * ratio;
    for (let i = 0; i < from.n; i++) {
      let d1 = Infinity,
        d2 = Infinity,
        j1 = -1;
      const oi = i * 128;
      for (let j = 0; j < to.n; j++) {
        // squared distance between unit vectors: 2 − 2·dot
        let dot = 0;
        const oj = j * 128;
        for (let k = 0; k < 128; k++) dot += from.desc[oi + k] * to.desc[oj + k];
        const d = 2 - 2 * dot;
        if (d < d1) {
          d2 = d1;
          d1 = d;
          j1 = j;
        } else if (d < d2) d2 = d;
      }
      if (j1 >= 0 && d1 < r2 * d2) out[i] = j1;
    }
    return out;
  };
  const ab = best(a, b),
    ba = best(b, a),
    out: [number, number][] = [];
  for (let i = 0; i < a.n; i++) if (ab[i] >= 0 && ba[ab[i]] === i) out.push([i, ab[i]]);
  return out;
}
