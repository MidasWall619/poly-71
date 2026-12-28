// How far away the surface is in each photo, from how its markings line up with the neighbouring photos (plane-sweep
// stereo): for every distance in turn, each neighbour is warped as if the whole surface were at that distance, and
// where its markings then match the photo's own (normalised cross-correlation over a small window), the surface is
// there. The outline carving gives a head start: the surface is never nearer than the carved solid, so only a short
// way behind it is searched.
//
// Where a depth is found, the photo saw past everything in front of it, so that space is empty: this is what lets a
// scan carve into a hollow or bring a flat top down, which outlines alone can't. Plain surfaces have nothing to
// match, so there the outline carving stands.
import { toGray, type Gray, type RGBA } from './image';
import { project, undistort, type Camera } from './camera';
import type { Mask } from './silhouette';
import type { Mesh } from './carve';
import { rodrigues, type M3, type V3 } from './linalg';

export interface DepthMap {
  /** The camera, at this map's size. */
  cam: Camera & { R: M3 };
  w: number;
  h: number;
  /** Distance along the camera's view (its z), mm; NaN where nothing was found. */
  z: Float32Array;
}

const shrinkGray = (g: Gray, k: number): Gray => {
  if (k <= 1) return g;
  const w = Math.floor(g.w / k),
    h = Math.floor(g.h / k),
    v = new Float32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) s += g.v[(y * k + j) * g.w + x * k + i];
      v[y * w + x] = s / (k * k);
    }
  return { w, h, v };
};
const small = (c: Camera, k: number): Camera & { R: M3 } => ({
  ...c,
  f: c.f / k,
  cx: (c.cx + 0.5) / k - 0.5,
  cy: (c.cy + 0.5) / k - 0.5,
  w: Math.floor(c.w / k),
  h: Math.floor(c.h / k),
  R: rodrigues(c.r),
});
const centre = (c: { R: M3; t: ArrayLike<number> }): V3 => [
  -(c.R[0] * c.t[0] + c.R[3] * c.t[1] + c.R[6] * c.t[2]),
  -(c.R[1] * c.t[0] + c.R[4] * c.t[1] + c.R[7] * c.t[2]),
  -(c.R[2] * c.t[0] + c.R[5] * c.t[1] + c.R[8] * c.t[2]),
];

/** The carved solid's nearest surface in a photo: its distance at every pixel (Infinity where it isn't). */
function hullDepth(m: Mesh, c: Camera & { R: M3 }): Float32Array {
  const z = new Float32Array(c.w * c.h).fill(Infinity),
    n = m.pos.length / 3,
    P = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const p = project(c, [m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]]);
    P[i * 3] = p[0];
    P[i * 3 + 1] = p[1];
    P[i * 3 + 2] = p[2];
  }
  for (let t = 0; t < m.tri.length; t += 3) {
    const a = m.tri[t] * 3,
      b = m.tri[t + 1] * 3,
      d = m.tri[t + 2] * 3;
    if (!(P[a + 2] > 0 && P[b + 2] > 0 && P[d + 2] > 0)) continue;
    const x0 = Math.max(0, Math.floor(Math.min(P[a], P[b], P[d]))),
      x1 = Math.min(c.w - 1, Math.ceil(Math.max(P[a], P[b], P[d]))),
      y0 = Math.max(0, Math.floor(Math.min(P[a + 1], P[b + 1], P[d + 1]))),
      y1 = Math.min(c.h - 1, Math.ceil(Math.max(P[a + 1], P[b + 1], P[d + 1]))),
      den = (P[b + 1] - P[d + 1]) * (P[a] - P[d]) + (P[d] - P[b]) * (P[a + 1] - P[d + 1]);
    if (Math.abs(den) < 1e-12) continue;
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const l0 = ((P[b + 1] - P[d + 1]) * (x - P[d]) + (P[d] - P[b]) * (y - P[d + 1])) / den,
          l1 = ((P[d + 1] - P[a + 1]) * (x - P[d]) + (P[a] - P[d]) * (y - P[d + 1])) / den,
          l2 = 1 - l0 - l1;
        if (l0 < -1e-6 || l1 < -1e-6 || l2 < -1e-6) continue;
        const zz = l0 * P[a + 2] + l1 * P[b + 2] + l2 * P[d + 2],
          o = y * c.w + x;
        if (zz < z[o]) z[o] = zz;
      }
  }
  return z;
}

/** Box sums over (2r+1)² windows of a w × h array (edges clamped). */
function boxSum(a: Float32Array, w: number, h: number, r: number): Float32Array {
  const t = new Float32Array(w * h),
    o = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    let s = 0;
    for (let x = -r; x <= r; x++) s += a[y * w + Math.max(0, Math.min(w - 1, x))];
    for (let x = 0; x < w; x++) {
      t[y * w + x] = s;
      s += a[y * w + Math.min(w - 1, x + r + 1)] - a[y * w + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < w; x++) {
    let s = 0;
    for (let y = -r; y <= r; y++) s += t[Math.max(0, Math.min(h - 1, y)) * w + x];
    for (let y = 0; y < h; y++) {
      o[y * w + x] = s;
      s += t[Math.min(h - 1, y + r + 1) * w + x] - t[Math.max(0, y - r) * w + x];
    }
  }
  return o;
}

export interface DepthOptions {
  /** How far behind the carved surface to look, mm. */
  behind: number;
  /** Depth step, mm. */
  step: number;
  /** How far in front of the carved surface to look too, mm (a coarse carving can sit a little inside). */
  ahead?: number;
  /** Work on photos about this many pixels wide. */
  width?: number;
  /** At most this many photos get a depth map (spread round). */
  most?: number;
}

/** Depth maps for the placed photos, as far as their markings allow. */
export function depthMaps(
  photos: RGBA[],
  cams: (Camera | null)[],
  masks: Mask[],
  hull: Mesh,
  o: DepthOptions,
  onProgress?: (f: number) => void,
): DepthMap[] {
  const idx = cams.map((c, i) => (c ? i : -1)).filter(i => i >= 0);
  if (idx.length < 3) return [];
  const k = Math.max(1, Math.round(photos[idx[0]].w / (o.width ?? 400))),
    G = new Map<number, Gray>(),
    C = new Map<number, Camera & { R: M3 }>();
  for (const i of idx) {
    G.set(i, shrinkGray(toGray(photos[i]), k));
    C.set(i, small(cams[i]!, k));
  }
  // the middle of the object, to judge how photos look at it
  let mid: V3 = [0, 0, 0];
  for (let i = 0; i < hull.pos.length; i += 3)
    mid = [mid[0] + hull.pos[i], mid[1] + hull.pos[i + 1], mid[2] + hull.pos[i + 2]];
  mid = mid.map(v => (v * 3) / hull.pos.length) as V3;
  const look = (i: number) => {
    const c = centre(C.get(i)!),
      d = [mid[0] - c[0], mid[1] - c[1], mid[2] - c[2]],
      l = Math.hypot(d[0], d[1], d[2]);
    return d.map(v => v / l);
  };
  const refs = idx.filter((_, j) => idx.length <= (o.most ?? 24) || j % Math.ceil(idx.length / (o.most ?? 24)) === 0);
  const out: DepthMap[] = [];
  refs.forEach((r, ri) => {
    onProgress?.(ri / refs.length);
    const cr = C.get(r)!,
      gr = G.get(r)!,
      w = cr.w,
      h = cr.h,
      lr = look(r);
    // neighbours: 8° to 40° away, closest to 20°
    const nb = idx
      .filter(i => i !== r)
      .map(i => {
        const l = look(i),
          a = (Math.acos(Math.max(-1, Math.min(1, l[0] * lr[0] + l[1] * lr[1] + l[2] * lr[2]))) * 180) / Math.PI;
        return { i, a };
      })
      .filter(x => x.a > 8 && x.a < 40)
      .sort((x, y) => Math.abs(x.a - 20) - Math.abs(y.a - 20))
      .slice(0, 3)
      .map(x => x.i);
    const z = new Float32Array(w * h).fill(NaN);
    if (nb.length < 2) {
      out.push({ cam: cr, w, h, z });
      return;
    }
    const hz = hullDepth(hull, cr),
      m = masks[r];
    // the part of the photo the object covers
    let x0 = w,
      x1 = -1,
      y0 = h,
      y1 = -1;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++)
        if (Number.isFinite(hz[y * w + x]) && m.m[Math.min(m.h - 1, y * k) * m.w + Math.min(m.w - 1, x * k)] === 1) {
          x0 = Math.min(x0, x);
          x1 = Math.max(x1, x);
          y0 = Math.min(y0, y);
          y1 = Math.max(y1, y);
        }
    if (x1 < 0) {
      out.push({ cam: cr, w, h, z });
      return;
    }
    // a margin, so the outline's edge is inside the crop
    x0 = Math.max(0, x0 - 5);
    y0 = Math.max(0, y0 - 5);
    x1 = Math.min(w - 1, x1 + 5);
    y1 = Math.min(h - 1, y1 + 5);
    const W = x1 - x0 + 1,
      H = y1 - y0 + 1,
      R = 2,
      N = (2 * R + 1) ** 2,
      ref = new Float32Array(W * H),
      ray: [number, number][] = [];
    let zmin = Infinity,
      zmax = -Infinity;
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const v = hz[(y + y0) * w + x + x0];
        ref[y * W + x] = gr.v[(y + y0) * w + x + x0];
        ray.push(undistort(cr, x + x0, y + y0));
        if (Number.isFinite(v)) {
          zmin = Math.min(zmin, v);
          zmax = Math.max(zmax, v);
        }
      }
    // pixels close to the outline: there neighbouring photos see different points of the rim, so a match lands behind
    // the surface and would shave it. The outline carving already has that part.
    const outside = new Float32Array(W * H);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++)
        outside[y * W + x] = m.m[Math.min(m.h - 1, (y + y0) * k) * m.w + Math.min(m.w - 1, (x + x0) * k)] === 1 ? 0 : 1;
    const nearEdge = boxSum(outside, W, H, R + 1);
    zmax += o.behind;
    const ahead = o.ahead ?? 2 * o.step;
    zmin -= ahead;
    const steps = Math.min(400, Math.ceil((zmax - zmin) / o.step)),
      // the centre's own texture: a window can borrow texture from across an edge, a 3×3 core much less so
      s1 = boxSum(ref, W, H, 1),
      s11 = boxSum(
        ref.map(v => v * v),
        W,
        H,
        1,
      ),
      sR = boxSum(ref, W, H, R),
      sRR = boxSum(
        ref.map(v => v * v),
        W,
        H,
        R,
      ),
      best = new Float32Array(W * H).fill(-2),
      bestK = new Int32Array(W * H).fill(-1),
      scores: Float32Array[] = [];
    // the neighbours as seen from this photo's frame
    const rel = nb.map(i => {
      const c = C.get(i)!,
        Rr = cr.R,
        Rn = c.R,
        // X_n = Rn (Rrᵀ (X_r − t_r)) + t_n
        M: number[] = [],
        tn: number[] = [];
      for (let a = 0; a < 3; a++)
        for (let b = 0; b < 3; b++)
          M.push(Rn[a * 3] * Rr[b * 3] + Rn[a * 3 + 1] * Rr[b * 3 + 1] + Rn[a * 3 + 2] * Rr[b * 3 + 2]);
      for (let a = 0; a < 3; a++)
        tn.push(c.t[a] - (M[a * 3] * cr.t[0] + M[a * 3 + 1] * cr.t[1] + M[a * 3 + 2] * cr.t[2]));
      return { c, g: G.get(i)!, M, tn };
    });
    const warped = new Float32Array(W * H),
      valid = new Float32Array(W * H);
    for (let s = 0; s <= steps; s++) {
      const zz = zmin + s * o.step,
        sc = new Float32Array(W * H),
        cnt = new Float32Array(W * H);
      for (const nn of rel) {
        for (let p = 0; p < W * H; p++) {
          const [a, b] = ray[p],
            X = a * zz,
            Y = b * zz,
            M = nn.M,
            xn = M[0] * X + M[1] * Y + M[2] * zz + nn.tn[0],
            yn = M[3] * X + M[4] * Y + M[5] * zz + nn.tn[1],
            zn = M[6] * X + M[7] * Y + M[8] * zz + nn.tn[2];
          if (zn <= 1e-6) {
            valid[p] = 0;
            continue;
          }
          const u0 = xn / zn,
            v0 = yn / zn,
            r2 = u0 * u0 + v0 * v0,
            dd = 1 + nn.c.k1 * r2 + nn.c.k2 * r2 * r2,
            u = nn.c.f * u0 * dd + nn.c.cx,
            v = nn.c.f * v0 * dd + nn.c.cy;
          if (u < 0 || v < 0 || u > nn.c.w - 1.001 || v > nn.c.h - 1.001) {
            valid[p] = 0;
            continue;
          }
          const i = Math.floor(u),
            j = Math.floor(v),
            fx = u - i,
            fy = v - j,
            q = j * nn.g.w + i,
            g = nn.g.v;
          warped[p] =
            (g[q] * (1 - fx) + g[q + 1] * fx) * (1 - fy) + (g[q + nn.g.w] * (1 - fx) + g[q + nn.g.w + 1] * fx) * fy;
          valid[p] = 1;
        }
        const sW = boxSum(warped, W, H, R),
          sWW = boxSum(
            warped.map(v => v * v),
            W,
            H,
            R,
          ),
          sRW = boxSum(
            warped.map((v, p) => v * ref[p]),
            W,
            H,
            R,
          ),
          sV = boxSum(valid, W, H, R);
        for (let p = 0; p < W * H; p++) {
          if (sV[p] < N - 0.5) continue;
          const vr = sRR[p] - (sR[p] * sR[p]) / N,
            vw = sWW[p] - (sW[p] * sW[p]) / N;
          if (vr < N * 16 || vw < N * 16) continue; // plain here: nothing to match
          sc[p] += (sRW[p] - (sR[p] * sW[p]) / N) / Math.sqrt(vr * vw);
          cnt[p]++;
        }
      }
      for (let p = 0; p < W * H; p++) {
        if (cnt[p] < 2) {
          sc[p] = -2;
          continue;
        }
        sc[p] /= cnt[p];
        const hzp = hz[(Math.floor(p / W) + y0) * w + (p % W) + x0];
        // only on or behind the carved surface, and not far behind
        if (!(zz >= hzp - ahead && zz <= hzp + o.behind)) {
          sc[p] = -2;
          continue;
        }
        if (sc[p] > best[p]) {
          best[p] = sc[p];
          bestK[p] = s;
        }
      }
      scores.push(sc);
    }
    // keep clear, unambiguous matches; refine to a fraction of a step
    for (let p = 0; p < W * H; p++) {
      const kb = bestK[p];
      if (kb < 0 || best[p] < 0.7) continue;
      if (s11[p] - (s1[p] * s1[p]) / 9 < 9 * 16) continue;
      if (nearEdge[p] > 0) continue;
      // another peak, clear of this one's own slope (which spans a few pixels' worth of depth)
      let lo = kb,
        hi = kb;
      while (lo > 0 && scores[lo - 1][p] < scores[lo][p]) lo--;
      while (hi < steps && scores[hi + 1][p] < scores[hi][p]) hi++;
      let second = -2;
      for (let s = 0; s <= steps; s++) if (s < lo || s > hi) second = Math.max(second, scores[s][p]);
      if (second > best[p] - 0.1) continue;
      // a real match is a sharp peak: a shading ramp matches almost as well at every depth
      if (Math.min(best[p] - scores[lo][p], best[p] - scores[hi][p]) < 0.25) continue;
      let zk = kb;
      if (kb > 0 && kb < steps) {
        const a = scores[kb - 1][p],
          b = scores[kb][p],
          c = scores[kb + 1][p],
          den = a - 2 * b + c;
        if (a > -2 && c > -2 && den < 0) zk = kb + Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / den));
      }
      z[(Math.floor(p / W) + y0) * w + (p % W) + x0] = zmin + zk * o.step;
    }
    out.push({ cam: cr, w, h, z: agreeing(z, w, h, R, 8 * o.step) });
  });
  return out;
}

/**
 * What the depth maps say about a point: how far it is inside (positive) or in front of the seen surface (negative,
 * mm). A point counts as empty only when at least `agree` maps saw past it; otherwise they have no say (Infinity).
 */
/** Keeps a depth only where most of the pixels round it found one close to it. A match window that reaches over an edge
 * takes the depth of whatever textured thing is behind; the plain pixels beside it found nothing, so it goes. */
function agreeing(z: Float32Array, w: number, h: number, R: number, tol: number) {
  const out = new Float32Array(w * h).fill(NaN),
    need = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const z0 = z[y * w + x];
      if (!Number.isFinite(z0)) continue;
      let n = 0;
      for (let dy = -R; dy <= R; dy++)
        for (let dx = -R; dx <= R; dx++) {
          const xx = x + dx,
            yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          const v = z[yy * w + xx];
          if (Math.abs(v - z0) <= tol) n++;
        }
      if (n >= need) out[y * w + x] = z0;
    }
  return out;
}

export function depthValue(maps: DepthMap[], margin: number, agree = 3) {
  return (x: number, y: number, z: number) => {
    // the `agree` largest amounts in front, kept in order
    const top = new Array(agree).fill(-Infinity);
    for (const d of maps) {
      const c = d.cam,
        X = c.R[0] * x + c.R[1] * y + c.R[2] * z + c.t[0],
        Y = c.R[3] * x + c.R[4] * y + c.R[5] * z + c.t[1],
        Z = c.R[6] * x + c.R[7] * y + c.R[8] * z + c.t[2];
      if (Z <= 1e-6) continue;
      const a = X / Z,
        b = Y / Z,
        r2 = a * a + b * b,
        dd = 1 + c.k1 * r2 + c.k2 * r2 * r2,
        u = Math.round(c.f * a * dd + c.cx),
        v = Math.round(c.f * b * dd + c.cy);
      if (u < 0 || v < 0 || u >= d.w || v >= d.h) continue;
      const zm = d.z[v * d.w + u];
      if (!Number.isFinite(zm)) continue;
      const e = zm - Z - margin; // > 0: the point is that far in front of what this photo saw
      if (e <= top[agree - 1]) continue;
      let i = agree - 1;
      while (i > 0 && top[i - 1] < e) {
        top[i] = top[i - 1];
        i--;
      }
      top[i] = e;
    }
    const e = top[agree - 1];
    return e > 0 ? -e : Infinity;
  };
}
