// Telling the object from what is behind it, in one photo. The background is the same in every photo (a plain
// backdrop and table, and the mat's paper), so its colours are learned from places the object can't be: the
// photo's edges, and, with the mat, the paper between and outside the markers. A pixel is background if its colour
// is near one of those, allowing for shadow (darker, same hue). The markers themselves are marked "can't tell",
// so they never cut anything away. Small specks are cleaned up and the object is what's left.
import type { RGBA } from './image';
import { project, type Camera } from './camera';
import { rodrigues } from './linalg';
import { CODES, markerCorners, type MatSpec } from './mat';
import { squareTo } from './markers';

/** Per pixel: 0 background, 1 object, 2 can't tell. */
export interface Mask {
  w: number;
  h: number;
  m: Uint8Array;
}
type C3 = [number, number, number];

/** The share of samples nearer this colour than about 6% of full brightness... per channel, as a rough count. */
function share(samples: C3[], c: C3, _k: number) {
  let n = 0;
  for (const s of samples) if (Math.abs(s[0] - c[0]) + Math.abs(s[1] - c[1]) + Math.abs(s[2] - c[2]) < 45) n++;
  return n / samples.length;
}
/** Groups of similar colours (k-means), each with its centre. */
function clusters(samples: C3[], k: number): C3[] {
  if (!samples.length) return [];
  // spread the starting centres out (k-means++ without the randomness: the farthest so far)
  const c: C3[] = [samples[0]];
  while (c.length < k) {
    let far = samples[0],
      fd = -1;
    for (const s of samples) {
      const d = Math.min(...c.map(q => (q[0] - s[0]) ** 2 + (q[1] - s[1]) ** 2 + (q[2] - s[2]) ** 2));
      if (d > fd) [fd, far] = [d, s];
    }
    if (fd < 30) break;
    c.push(far);
  }
  for (let it = 0; it < 12; it++) {
    const sum = c.map(() => [0, 0, 0, 0]);
    for (const s of samples) {
      let b = 0,
        bd = Infinity;
      c.forEach((q, i) => {
        const d = (q[0] - s[0]) ** 2 + (q[1] - s[1]) ** 2 + (q[2] - s[2]) ** 2;
        if (d < bd) [bd, b] = [d, i];
      });
      sum[b][0] += s[0];
      sum[b][1] += s[1];
      sum[b][2] += s[2];
      sum[b][3]++;
    }
    sum.forEach((s, i) => s[3] && (c[i] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]]));
  }
  return c;
}

/**
 * The object's outline in one photo. With the mat (camera known), the paper is learned too and the markers are
 * left out; without it, only the photo's edges teach the background.
 */
export function silhouette(im: RGBA, cam: Camera | null, mat: MatSpec | null): Mask {
  const { w, h, data } = im,
    px = (x: number, y: number): C3 => {
      const o = (Math.round(y) * w + Math.round(x)) * 4;
      return [data[o], data[o + 1], data[o + 2]];
    },
    samples: C3[] = [];
  // the photo's edges
  const band = Math.max(3, Math.round(Math.min(w, h) * 0.03)),
    stride = Math.max(1, Math.round((w + h) / 300));
  for (let x = 0; x < w; x += stride)
    for (const y of [Math.floor(band / 2), h - 1 - Math.floor(band / 2)]) samples.push(px(x, y));
  for (let y = 0; y < h; y += stride)
    for (const x of [Math.floor(band / 2), w - 1 - Math.floor(band / 2)]) samples.push(px(x, y));
  const cm = cam ? { ...cam, R: rodrigues(cam.r) } : null;
  if (cm && mat) {
    // the paper: rings of points just outside the markers (inside them is where the object stands, so it may hide them)
    for (const rad of [mat.ring + mat.size * 0.95, mat.ring + mat.size * 1.4])
      for (let a = 0; a < 360; a += 2) {
        const p = project(cm, [rad * Math.cos((a * Math.PI) / 180), rad * Math.sin((a * Math.PI) / 180), 0]);
        if (p[0] >= 0 && p[1] >= 0 && p[0] < w - 1 && p[1] < h - 1) samples.push(px(p[0], p[1]));
      }
  }
  // a colour seen in only a few places is the object in front of a sample, not the background
  const bg = clusters(samples, 6).filter(c => share(samples, c, 6) >= 0.06);
  // a pixel is background if it is near one of the background colours, allowing for shadow and a little glare
  const isBg = (r: number, g: number, b: number) => {
    const L = r + g + b + 1;
    for (const c of bg) {
      const Lc = c[0] + c[1] + c[2] + 1,
        k = L / Lc;
      if (k < 0.42 || k > 1.3) continue;
      // hue and saturation: the colour with brightness taken out
      const dr = r / L - c[0] / Lc,
        dg = g / L - c[1] / Lc,
        db = b / L - c[2] / Lc,
        dc = Math.sqrt(dr * dr + dg * dg + db * db),
        // darker pixels have noisier hue, so they are allowed more
        tol = 0.035 + 0.04 * Math.max(0, 1 - k);
      if (dc < tol) return true;
    }
    return false;
  };
  // how bright the paper is, for telling a printed black cell from a dark object
  const paperL = Math.max(60, ...bg.map(c => c[0] + c[1] + c[2]));
  const m = new Uint8Array(w * h);
  for (let i = 0, o = 0; i < m.length; i++, o += 4) m[i] = isBg(data[o], data[o + 1], data[o + 2]) ? 0 : 1;
  clean(m, w, h);
  // The markers: we know exactly what each should look like, cell by cell. Where the photo shows what was printed
  // there (a black cell dark, a white cell paper-coloured) it is background; where it shows something else, the
  // object is in front. Right at the edges between cells, where a fraction of a pixel decides, it can't tell.
  if (cm && mat) {
    for (let i = 0; i < mat.count; i++) {
      const k = markerCorners(mat, i),
        q = k.map(p => project(cm, [p[0], p[1], 0])).map(p => [p[0], p[1]] as [number, number]);
      if (q.some(p => !Number.isFinite(p[0]))) continue;
      const H = squareTo(q);
      if (!H) continue;
      const Hi = invert3([H[0], H[1], H[2], H[3], H[4], H[5], H[6], H[7], 1]),
        side = Math.max(...q.map((p, j) => Math.hypot(q[(j + 1) % 4][0] - p[0], q[(j + 1) % 4][1] - p[1]))),
        // a pixel and a half of give at the cell edges, as a share of a cell
        give = Math.min(0.45, (1.5 * 6) / Math.max(1, side)),
        x0 = Math.max(0, Math.floor(Math.min(...q.map(p => p[0])) - 2)),
        x1 = Math.min(w - 1, Math.ceil(Math.max(...q.map(p => p[0])) + 2)),
        y0 = Math.max(0, Math.floor(Math.min(...q.map(p => p[1])) - 2)),
        y1 = Math.min(h - 1, Math.ceil(Math.max(...q.map(p => p[1])) + 2));
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const z = Hi[6] * x + Hi[7] * y + Hi[8],
            u = ((Hi[0] * x + Hi[1] * y + Hi[2]) / z) * 6,
            v = ((Hi[3] * x + Hi[4] * y + Hi[5]) / z) * 6;
          if (u < -give || v < -give || u > 6 + give || v > 6 + give) continue; // the paper round it: already done
          const fu = u - Math.floor(u),
            fv = v - Math.floor(v),
            edge = Math.min(fu, 1 - fu, fv, 1 - fv) < give || u < give || v < give || u > 6 - give || v > 6 - give;
          const o = y * w + x;
          if (edge) {
            // the marker's own outer edge or a cell edge: undecided unless it's plainly the object's colour
            if (m[o] !== 1 || isDarkNeutral(data, o * 4, paperL)) m[o] = 2;
            continue;
          }
          const r = Math.floor(v),
            c = Math.floor(u),
            black = r === 0 || c === 0 || r === 5 || c === 5 || !!(CODES[i] & (1 << (15 - ((r - 1) * 4 + (c - 1))))),
            d = o * 4;
          m[o] = black ? (isDarkNeutral(data, d, paperL) ? 0 : 1) : isBg(data[d], data[d + 1], data[d + 2]) ? 0 : 1;
        }
    }
  }
  return { w, h, m };
}
/** A pixel as dark and colourless as printed black: much darker than the paper, with little colour. */
function isDarkNeutral(d: Uint8ClampedArray | Uint8Array, o: number, paperL: number) {
  const r = d[o],
    g = d[o + 1],
    b = d[o + 2],
    L = r + g + b;
  return L < paperL * 0.42 && Math.max(r, g, b) - Math.min(r, g, b) < 28 + L * 0.08;
}
const invert3 = (A: number[]) => {
  const d =
      A[0] * (A[4] * A[8] - A[5] * A[7]) - A[1] * (A[3] * A[8] - A[5] * A[6]) + A[2] * (A[3] * A[7] - A[4] * A[6]),
    o = [
      A[4] * A[8] - A[5] * A[7],
      A[2] * A[7] - A[1] * A[8],
      A[1] * A[5] - A[2] * A[4],
      A[5] * A[6] - A[3] * A[8],
      A[0] * A[8] - A[2] * A[6],
      A[2] * A[3] - A[0] * A[5],
      A[3] * A[7] - A[4] * A[6],
      A[1] * A[6] - A[0] * A[7],
      A[0] * A[4] - A[1] * A[3],
    ];
  return o.map(x => x / d);
};
/** Removes specks (tiny islands of object, tiny holes in it) and keeps the main object. */
function clean(m: Uint8Array, w: number, h: number) {
  const n = w * h,
    lab = new Int32Array(n).fill(-1),
    stack: number[] = [];
  const blobs = (val: number) => {
    const out: { size: number; px: number[] }[] = [];
    lab.fill(-1);
    for (let i = 0; i < n; i++) {
      if (m[i] !== val || lab[i] >= 0) continue;
      const px: number[] = [];
      lab[i] = out.length;
      stack.push(i);
      while (stack.length) {
        const p = stack.pop()!;
        px.push(p);
        const x = p % w,
          y = (p - x) / w;
        for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1])
          if (q >= 0 && m[q] === val && lab[q] < 0) {
            lab[q] = out.length;
            stack.push(q);
          }
      }
      out.push({ size: px.length, px });
    }
    return out;
  };
  // object islands: keep the biggest, and others at least a twentieth of its size
  const obj = blobs(1),
    big = Math.max(0, ...obj.map(b => b.size));
  for (const b of obj) if (b.size < Math.max(n * 0.0004, big / 20)) for (const p of b.px) m[p] = 0;
  // background holes inside the object smaller than a speck are filled; bigger ones (a real hole through it) stay
  for (const b of blobs(0)) {
    if (b.size > n * 0.00015) continue;
    const touches = b.px.some(p => {
      const x = p % w,
        y = (p - x) / w;
      return x === 0 || y === 0 || x === w - 1 || y === h - 1;
    });
    if (!touches) for (const p of b.px) m[p] = 1;
  }
}
