// TEST ONLY: photographs of known objects standing on the printed photo mat, made by tracing rays, so the photo-to-STL
// pipeline can be checked against exact answers (where each camera was, its focal length and lens bend, and the
// object's true volume). Light comes from one side with a hard shadow, and the table is a plain colour, as in a
// real setup with a consistent background.
import { MATS, CODES, markerCorners, type MatSpec } from '../src/shared/photo/mat';
import { lookAt, undistort, type Camera } from '../src/shared/photo/camera';
import { rodrigues, unrodrigues, type V3 } from '../src/shared/photo/linalg';
import { deflateSync } from 'zlib';

export type Shape =
  | { t: 'sphere'; c: V3; r: number; col: V3 }
  | { t: 'box'; c: V3; h: V3; turn: number; col: V3 }
  | { t: 'cyl'; c: V3; r: number; z0: number; z1: number; col: V3 }
  /** A cup: an upright cylinder with a round hollow open at the top, its floor at zf. */
  | { t: 'cup'; c: V3; r: number; ri: number; z0: number; zf: number; z1: number; col: V3 };
export interface Scene {
  mat: MatSpec;
  shapes: Shape[];
  /** Paint a pattern on the object (for photos with no mat, where the object's own markings are matched). */
  speckle?: boolean;
  /** The table's colour. */
  table?: V3;
  /** No mat on the table (photos taken without it). */
  noMat?: boolean;
  /** A patterned table (newspaper, a cutting mat): markings round a plain object. */
  tableTex?: boolean;
}
const LIGHT = (() => {
  const l: V3 = [-0.45, -0.35, 0.82],
    n = Math.hypot(...l);
  return l.map(x => x / n) as V3;
})();

/** Where a ray first hits a shape: distance along it and the surface direction there. */
function hit(s: Shape, o: V3, d: V3): { t: number; n: V3 } | null {
  if (s.t === 'sphere') {
    const oc = [o[0] - s.c[0], o[1] - s.c[1], o[2] - s.c[2]],
      b = oc[0] * d[0] + oc[1] * d[1] + oc[2] * d[2],
      c = oc[0] ** 2 + oc[1] ** 2 + oc[2] ** 2 - s.r * s.r,
      disc = b * b - c;
    if (disc < 0) return null;
    const t = -b - Math.sqrt(disc);
    if (t < 1e-6) return null;
    const p = [o[0] + d[0] * t - s.c[0], o[1] + d[1] * t - s.c[1], o[2] + d[2] * t - s.c[2]];
    return { t, n: [p[0] / s.r, p[1] / s.r, p[2] / s.r] };
  }
  if (s.t === 'cup') {
    // every surface the ray crosses; the nearest is the one seen
    const ox = o[0] - s.c[0],
      oy = o[1] - s.c[1],
      a = d[0] * d[0] + d[1] * d[1],
      b = ox * d[0] + oy * d[1],
      cands: { t: number; n: V3 }[] = [];
    const at = (t: number) => [ox + d[0] * t, oy + d[1] * t, o[2] + d[2] * t];
    if (a > 1e-12)
      for (const [R, inner] of [
        [s.r, false],
        [s.ri, true],
      ] as [number, boolean][]) {
        const c = ox * ox + oy * oy - R * R,
          disc = b * b - a * c;
        if (disc < 0) continue;
        for (const sg of [-1, 1]) {
          const t = (-b + sg * Math.sqrt(disc)) / a,
            p = at(t);
          if (inner ? p[2] < s.zf || p[2] > s.z1 : p[2] < s.z0 || p[2] > s.z1) continue;
          if (!inner && sg > 0) continue;
          cands.push({ t, n: inner ? [-p[0] / R, -p[1] / R, 0] : [p[0] / R, p[1] / R, 0] });
        }
      }
    if (Math.abs(d[2]) > 1e-12) {
      const flat = (z: number, n: number, ok: (rr: number) => boolean) => {
        const t = (z - o[2]) / d[2],
          p = at(t);
        if (ok(p[0] * p[0] + p[1] * p[1])) cands.push({ t, n: [0, 0, n] });
      };
      flat(s.z0, -1, rr => rr <= s.r * s.r);
      flat(s.z1, 1, rr => rr <= s.r * s.r && rr >= s.ri * s.ri);
      flat(s.zf, 1, rr => rr <= s.ri * s.ri);
    }
    const best = cands.filter(c => c.t > 1e-6).sort((x, y) => x.t - y.t)[0];
    return best ?? null;
  }
  if (s.t === 'cyl') {
    // upright cylinder, axis along z through c
    const ox = o[0] - s.c[0],
      oy = o[1] - s.c[1],
      a = d[0] * d[0] + d[1] * d[1],
      b = ox * d[0] + oy * d[1],
      c = ox * ox + oy * oy - s.r * s.r;
    let best: { t: number; n: V3 } | null = null;
    if (a > 1e-12) {
      const disc = b * b - a * c;
      if (disc >= 0) {
        const t = (-b - Math.sqrt(disc)) / a,
          z = o[2] + d[2] * t;
        if (t > 1e-6 && z >= s.z0 && z <= s.z1) best = { t, n: [(ox + d[0] * t) / s.r, (oy + d[1] * t) / s.r, 0] };
      }
    }
    for (const [z, nz] of [
      [s.z1, 1],
      [s.z0, -1],
    ]) {
      if (Math.abs(d[2]) < 1e-12) continue;
      const t = (z - o[2]) / d[2];
      if (t < 1e-6 || (best && t >= best.t)) continue;
      const x = ox + d[0] * t,
        y = oy + d[1] * t;
      if (x * x + y * y <= s.r * s.r) best = { t, n: [0, 0, nz] };
    }
    return best;
  }
  // box turned about z: work in its own frame
  const cs = Math.cos(-s.turn),
    sn = Math.sin(-s.turn),
    L = (v: V3, p: boolean): V3 => {
      const x = p ? v[0] - s.c[0] : v[0],
        y = p ? v[1] - s.c[1] : v[1],
        z = p ? v[2] - s.c[2] : v[2];
      return [x * cs - y * sn, x * sn + y * cs, z];
    };
  const lo = L(o, true),
    ld = L(d, false);
  let t0 = -Infinity,
    t1 = Infinity,
    ax = -1,
    sg = 0;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(ld[i]) < 1e-12) {
      if (Math.abs(lo[i]) > s.h[i]) return null;
      continue;
    }
    let a = (-s.h[i] - lo[i]) / ld[i],
      b = (s.h[i] - lo[i]) / ld[i],
      g = -1;
    if (a > b) {
      [a, b] = [b, a];
      g = 1;
    }
    if (a > t0) {
      t0 = a;
      ax = i;
      sg = g;
    }
    t1 = Math.min(t1, b);
  }
  if (t0 > t1 || t0 < 1e-6) return null;
  const nl: V3 = [0, 0, 0];
  nl[ax] = sg;
  const c2 = Math.cos(s.turn),
    s2 = Math.sin(s.turn);
  return { t: t0, n: [nl[0] * c2 - nl[1] * s2, nl[0] * s2 + nl[1] * c2, nl[2]] };
}
function first(sc: Scene, o: V3, d: V3) {
  let best: { t: number; n: V3; s: Shape } | null = null;
  for (const s of sc.shapes) {
    const h = hit(s, o, d);
    if (h && (!best || h.t < best.t)) best = { ...h, s };
  }
  return best;
}
const hash = (x: number, y: number, z: number) => {
  const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
  return s - Math.floor(s);
};
/** A pattern on the object's surface (small blocks of different brightness), so photos without a mat have corners to match. */
function speck(p: V3) {
  // patches of different brightness round scattered points (a Voronoi pattern, about 4 mm across), over a smooth
  // blotch: markings at all angles and several scales, like a real printed or worn surface
  const k = 0.25,
    q = p.map(v => v * k),
    i = q.map(Math.floor);
  let best = Infinity,
    val = 0;
  for (let a = -1; a <= 1; a++)
    for (let b = -1; b <= 1; b++)
      for (let c = -1; c <= 1; c++) {
        const x = i[0] + a,
          y = i[1] + b,
          z = i[2] + c,
          sx = x + hash(x, y, z),
          sy = y + hash(y, z, x),
          sz = z + hash(z, x, y),
          d = (sx - q[0]) ** 2 + (sy - q[1]) ** 2 + (sz - q[2]) ** 2;
        if (d < best) [best, val] = [d, hash(x + 0.5, y + 0.25, z + 0.75)];
      }
  return 0.2 + 0.85 * val + 0.25 * blotch(p.map(v => v * 0.9) as V3);
}
/** A smooth blotchy pattern (value noise). */
export function blotch(p: V3) {
  const k = 0.32,
    q = p.map(v => v * k),
    i = q.map(Math.floor),
    f = q.map((v, j) => v - i[j]).map(t => t * t * (3 - 2 * t));
  let v = 0;
  for (let a = 0; a < 2; a++)
    for (let b = 0; b < 2; b++)
      for (let c = 0; c < 2; c++)
        v += hash(i[0] + a, i[1] + b, i[2] + c) * (a ? f[0] : 1 - f[0]) * (b ? f[1] : 1 - f[1]) * (c ? f[2] : 1 - f[2]);
  return v;
}
function shade(sc: Scene, o: V3, d: V3): V3 {
  const h = first(sc, o, d);
  // the mat and table: the plane z = 0
  const tp = d[2] < -1e-9 ? -o[2] / d[2] : Infinity;
  if (h && h.t < tp) {
    const p: V3 = [o[0] + d[0] * h.t, o[1] + d[1] * h.t, o[2] + d[2] * h.t],
      lam = Math.max(0, h.n[0] * LIGHT[0] + h.n[1] * LIGHT[1] + h.n[2] * LIGHT[2]),
      lit = 0.38 + 0.62 * lam,
      tex = sc.speckle ? 0.3 + 0.9 * speck(p) : 1;
    return h.s.col.map(c => Math.min(255, c * lit * tex)) as V3;
  }
  if (tp === Infinity) return sc.table ?? [92, 108, 100];
  const p: V3 = [o[0] + d[0] * tp, o[1] + d[1] * tp, 0];
  let col: V3 = sc.table ?? [92, 108, 100];
  if (sc.tableTex) {
    const k = 0.35 + 0.85 * speck([p[0] * 1.3, p[1] * 1.3, 0]);
    col = [200 * k, 196 * k, 188 * k];
  }
  const paper = sc.mat.paper === 'a3' ? [148.5, 210] : sc.mat.paper === 'letter' ? [108, 139.7] : [105, 148.5];
  if (!sc.noMat && Math.abs(p[0]) < paper[0] && Math.abs(p[1]) < paper[1]) {
    col = [238, 236, 230];
    // only the marker nearest by angle can hold this point
    const near = Math.round((Math.atan2(p[1], p[0]) / (2 * Math.PI)) * sc.mat.count);
    for (const i of [((near % sc.mat.count) + sc.mat.count) % sc.mat.count]) {
      const k = markerCorners(sc.mat, i),
        c = [(k[0][0] + k[2][0]) / 2, (k[0][1] + k[2][1]) / 2],
        right = [(k[1][0] - k[0][0]) / sc.mat.size, (k[1][1] - k[0][1]) / sc.mat.size],
        up = [(k[0][0] - k[3][0]) / sc.mat.size, (k[0][1] - k[3][1]) / sc.mat.size],
        x = ((p[0] - c[0]) * right[0] + (p[1] - c[1]) * right[1]) / sc.mat.size + 0.5,
        y = 0.5 - ((p[0] - c[0]) * up[0] + (p[1] - c[1]) * up[1]) / sc.mat.size;
      if (x < 0 || x >= 1 || y < 0 || y >= 1) continue;
      const cc = Math.floor(x * 6),
        rr = Math.floor(y * 6),
        edge = rr === 0 || cc === 0 || rr === 5 || cc === 5,
        black = edge || CODES[i] & (1 << (15 - ((rr - 1) * 4 + (cc - 1))));
      if (black) col = [22, 22, 24];
      break;
    }
  }
  // the object's shadow on the plane
  if (first(sc, p, LIGHT)) col = col.map(c => c * 0.62) as V3;
  return col;
}

/** One photo: w × h RGBA, from camera c, with 2 × 2 samples per pixel for smooth edges. */
export function photo(sc: Scene, c: Camera): { w: number; h: number; data: Uint8ClampedArray } {
  const R = rodrigues(c.r),
    C: V3 = [
      -(R[0] * c.t[0] + R[3] * c.t[1] + R[6] * c.t[2]),
      -(R[1] * c.t[0] + R[4] * c.t[1] + R[7] * c.t[2]),
      -(R[2] * c.t[0] + R[5] * c.t[1] + R[8] * c.t[2]),
    ],
    data = new Uint8ClampedArray(c.w * c.h * 4),
    S = 2;
  for (let v = 0; v < c.h; v++)
    for (let u = 0; u < c.w; u++) {
      let acc = [0, 0, 0];
      for (let i = 0; i < S; i++)
        for (let j = 0; j < S; j++) {
          const [a, b] = undistort(c, u + (j + 0.5) / S - 0.5, v + (i + 0.5) / S - 0.5),
            dc = [a, b, 1],
            d: V3 = [
              R[0] * dc[0] + R[3] * dc[1] + R[6] * dc[2],
              R[1] * dc[0] + R[4] * dc[1] + R[7] * dc[2],
              R[2] * dc[0] + R[5] * dc[1] + R[8] * dc[2],
            ],
            n = Math.hypot(...d),
            col = shade(sc, C, [d[0] / n, d[1] / n, d[2] / n]);
          acc = acc.map((x, k) => x + col[k]);
        }
      const o = (v * c.w + u) * 4;
      data[o] = acc[0] / (S * S);
      data[o + 1] = acc[1] / (S * S);
      data[o + 2] = acc[2] / (S * S);
      data[o + 3] = 255;
    }
  return { w: c.w, h: c.h, data };
}
/** Cameras round the mat: n round at each of the given heights (degrees above level), all looking at the middle. */
export function ring(
  n: number,
  elevations: number[],
  dist: number,
  lens: { f: number; w: number; h: number; k1: number; k2: number },
  at: V3 = [0, 0, 20],
) {
  const out: Camera[] = [];
  elevations.forEach((el, k) => {
    for (let i = 0; i < n; i++) {
      const a = ((i + k * 0.5) / n) * 2 * Math.PI,
        e = (el * Math.PI) / 180,
        C: V3 = [
          at[0] + dist * Math.cos(e) * Math.cos(a),
          at[1] + dist * Math.cos(e) * Math.sin(a),
          at[2] + dist * Math.sin(e),
        ];
      out.push(lookAt(C, at, { ...lens, cx: lens.w / 2 + 3.5, cy: lens.h / 2 - 2.25 }));
    }
  });
  return out;
}
export { MATS };
/**
 * Cameras as a person holding a phone takes them: round the object in n steps at each height, each a few degrees
 * off where it was meant to be, nearer or farther, aimed a little off the middle and tilted a little. Fixed by seed.
 */
export function handheld(
  n: number,
  elevations: number[],
  dist: number,
  lens: { f: number; w: number; h: number; k1: number; k2: number },
  at: V3,
  seed = 7,
) {
  let s = seed >>> 0;
  const rnd = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296 - 0.5; // −0.5 to 0.5
  };
  const out: Camera[] = [];
  elevations.forEach((el, k) => {
    for (let i = 0; i < n; i++) {
      const a = ((i + k * 0.37 + rnd() * 0.3) / n) * 2 * Math.PI,
        e = ((el + rnd() * 8) * Math.PI) / 180,
        d = dist * (1 + rnd() * 0.2),
        aim: V3 = [at[0] + rnd() * 10, at[1] + rnd() * 10, at[2] + rnd() * 8],
        C: V3 = [
          aim[0] + d * Math.cos(e) * Math.cos(a),
          aim[1] + d * Math.cos(e) * Math.sin(a),
          aim[2] + d * Math.sin(e),
        ],
        c = lookAt(C, aim, { ...lens, cx: lens.w / 2 + 3.5, cy: lens.h / 2 - 2.25 }),
        roll = (rnd() * 10 * Math.PI) / 180,
        R = rodrigues(c.r),
        // turn the camera about its own forward axis: rows x and y of R mix
        cr = Math.cos(roll),
        sr = Math.sin(roll),
        Rn = [
          cr * R[0] - sr * R[3],
          cr * R[1] - sr * R[4],
          cr * R[2] - sr * R[5],
          sr * R[0] + cr * R[3],
          sr * R[1] + cr * R[4],
          sr * R[2] + cr * R[5],
          R[6],
          R[7],
          R[8],
        ],
        t: V3 = [cr * c.t[0] - sr * c.t[1], sr * c.t[0] + cr * c.t[1], c.t[2]];
      out.push({ ...c, r: unrodrigues(Rn), t });
    }
  });
  return out;
}
/** Where a photo's pixel lands on the object (for checking matches), or null if it shows the table. */
export function onObject(sc: Scene, c: Camera, x: number, y: number): V3 | null {
  const R = rodrigues(c.r),
    C: V3 = [
      -(R[0] * c.t[0] + R[3] * c.t[1] + R[6] * c.t[2]),
      -(R[1] * c.t[0] + R[4] * c.t[1] + R[7] * c.t[2]),
      -(R[2] * c.t[0] + R[5] * c.t[1] + R[8] * c.t[2]),
    ],
    [a, b] = undistort(c, x, y),
    d: V3 = [R[0] * a + R[3] * b + R[6], R[1] * a + R[4] * b + R[7], R[2] * a + R[5] * b + R[8]],
    n = Math.hypot(...d),
    u: V3 = [d[0] / n, d[1] / n, d[2] / n],
    h = first(sc, C, u);
  return h ? [C[0] + u[0] * h.t, C[1] + u[1] * h.t, C[2] + u[2] * h.t] : null;
}

/** A PNG file of an RGBA photo (for the browser test). */
export function png(w: number, h: number, data: Uint8ClampedArray): Buffer {
  const crcT = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (b: Buffer) => {
    let c = 0xffffffff;
    for (const x of b) c = crcT[(c ^ x) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (t: string, d: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(d.length);
    const td = Buffer.concat([Buffer.from(t), d]),
      c = Buffer.alloc(4);
    c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++)
    Buffer.from(data.buffer, data.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
