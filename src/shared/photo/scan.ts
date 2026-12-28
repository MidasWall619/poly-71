// Photos to a printable solid, from start to finish. Two ways to know where each photo was taken from:
//  - mat: the printed mat's markers (exact, true size, works on plain objects);
//  - free: the object's own markings, matched between photos (needs a patterned object; the person gives one
//    real size, since photos alone can't tell how big things are).
// Then the object's outline in every photo, and the solid that fits inside all of them (see carve.ts).
import type { RGBA } from './image';
import { toGray } from './image';
import { findMarkers } from './markers';
import { clearRadius, markerCorners, type MatSpec } from './mat';
import { calibrate, type Seen } from './calib';
import { silhouette, type Mask } from './silhouette';
import { carve, smooth, volume, watertight, type Box, type Mesh } from './carve';
import { features, type Features } from './features';
import { depthMaps, depthValue } from './depth';
import { reconstruct } from './sfm';
import { rodrigues, svd, unrodrigues, type M3, type V3 } from './linalg';
import { project, type Camera, type Lens } from './camera';

export interface ScanOptions {
  mode: 'mat' | 'free';
  mat?: MatSpec;
  /** How fine: cells across the object's longest side. */
  detail: number;
  /** Free mode: the object's real height (mm), floor to top. */
  height?: number;
  /** Free mode: the camera's focal length in pixels, if the photos say (35 mm equivalent turned to pixels). */
  focal?: number;
  /** Smooth the faint grid steps away. */
  smooth?: boolean;
  /** Carve hollows and flat tops from how the photos' markings line up (slower). On unless false. */
  depth?: boolean;
}
export interface ScanResult {
  mesh: Mesh;
  report: {
    photos: number;
    placed: number;
    /** Root-mean-square miss of what placed the cameras (marker corners or matched points), pixels. */
    rms: number;
    focal: number;
    size: V3;
    volume: number;
    triangles: number;
    closed: boolean;
    /** Photos that couldn't be placed, by number (from 1). */
    left: number[];
  };
}
type Progress = (what: string, f: number) => void;

/** The solid from these photos (all the same size, already turned upright). */
export function scan(photos: RGBA[], o: ScanOptions, onProgress: Progress = () => {}): ScanResult {
  if (photos.length < 4) throw new Error('Use at least 4 photos; 20 to 40 from all round, high and low, works best.');
  const { w, h } = photos[0];
  if (photos.some(p => p.w !== w || p.h !== h))
    throw new Error('All the photos need to be the same size, from the same camera.');
  return o.mode === 'mat' ? withMat(photos, o, onProgress) : freehand(photos, o, onProgress);
}

function withMat(photos: RGBA[], o: ScanOptions, onProgress: Progress): ScanResult {
  const mat = o.mat!,
    { w, h } = photos[0],
    seen: Seen[][] = photos.map((p, i) => {
      onProgress('Finding the mat', i / photos.length);
      return findMarkers(p).flatMap(m => {
        const k = markerCorners(mat, m.id);
        return m.corners.map((x, j) => ({ X: k[j], x }));
      });
    });
  onProgress('Working out the cameras', 0);
  const cal = calibrate(seen, w, h);
  const cams: (Camera | null)[] = cal.poses.map(p => (p ? { ...cal.lens, ...p, w, h } : null));
  const views = outlines(photos, cams, mat, onProgress);
  const R = clearRadius(mat),
    // first roughly, to find how tall the object is, then finely in a box round it
    rough = carve(views, { min: [-R, -R, 0], max: [R, R, 4 * R] }, (2 * R) / 60, 0);
  if (!rough.tri.length)
    throw new Error(
      "The object couldn't be told apart from the background. Use a plain backdrop in a colour the object hasn't got.",
    );
  const box = around(rough, 0.08, 0);
  const masksAll = photos.map((_, i) => views.find(v => v.cam === cams[i])?.mask ?? null);
  const say = depthSay(
    photos,
    cams.map((c, i) => (masksAll[i] ? c : null)),
    masksAll.map(m => m ?? ({ w: 1, h: 1, m: new Uint8Array(1) } as Mask)),
    rough,
    o,
    onProgress,
    (2 * R) / 30,
  );
  const mesh = fine(views, box, o, 0, onProgress, say);
  return finish(mesh, photos.length, cams, cal.rms, cal.lens.f);
}

function freehand(photos: RGBA[], o: ScanOptions, onProgress: Progress): ScanResult {
  if (!(o.height && o.height > 0))
    throw new Error('Type how tall the object really is, so the scan comes out the right size.');
  const { w, h } = photos[0],
    masks = photos.map((p, i) => {
      onProgress('Finding the object', i / photos.length);
      return silhouette(p, null, null);
    });
  // Look for markings everywhere that holds still: the object, and the table or cloth under it (a patterned one lets
  // a plain object be scanned). Round the object, not just outside its outline, though: where the object's edge
  // crosses the background is a corner that moves with every photo, not a real spot on anything.
  const band = Math.max(3, Math.round(Math.max(w, h) / 150));
  // the object and its surroundings each get their own share, so a big patterned table can't crowd out the object
  const sets = photos.map((p, i) => {
    onProgress('Finding markings', i / photos.length);
    const g = toGray(p),
      ok = awayFromEdge(masks[i], band),
      m = masks[i].m,
      // on the object right up to its edge (its own markings there are real), round it only away from the edge
      on = m.map(v => (v === 1 ? 1 : 0)),
      off = ok.map((v, k) => (v && m[k] !== 1 ? 1 : 0)),
      own = features(g, 2500, on);
    return { own, all: joinFeatures(own, features(g, 2500, off)) };
  });
  const lens0: Lens = { f: o.focal ?? 0.85 * Math.max(w, h), cx: w / 2, cy: h / 2, k1: 0, k2: 0 },
    placed = (r: ReturnType<typeof reconstruct>) => r.poses.filter(Boolean).length,
    why: string[] = [],
    attempt = (f: Features[]) => {
      try {
        return reconstruct(f, lens0, onProgress);
      } catch (e) {
        why.push((e as Error).message);
        return null;
      }
    };
  // The object's own markings first: a plain table's shading and the shadow only confuse them. If they place too
  // few photos (a plain object, or too little pattern on it), the surroundings help: a patterned table is as good as
  // the mat for placing photos.
  const ownN = [...sets.map(x => x.own.n)].sort((a, b) => a - b)[sets.length >> 1];
  let s = ownN >= 150 ? attempt(sets.map(x => x.own)) : null;
  if (!s || placed(s) < photos.length * 0.75) {
    const t = attempt(sets.map(x => x.all));
    if (t && (!s || placed(t) > placed(s))) s = t;
  }
  // the last attempt (with the surroundings too) gave the fuller reason
  if (!s)
    throw new Error(
      why[why.length - 1] ??
        'No two photos are far enough apart to judge depth from. Walk further round between photos.',
    );
  const placedIdx = s.poses.map((p, i) => (p ? i : -1)).filter(i => i >= 0);
  if (placedIdx.length < 4)
    throw new Error('Too few photos could be placed. Take more, closer together, all round the object.');
  const C = placedIdx.map(i => {
      const p = s.poses[i]!,
        R = rodrigues(p.r);
      return [0, 1, 2].map(k => -(R[k] * p.t[0] + R[3 + k] * p.t[1] + R[6 + k] * p.t[2])) as V3;
    }),
    mc = [0, 1, 2].map(k => C.reduce((a, c) => a + c[k], 0) / C.length) as V3;
  // which spots are on the object: inside its outline in most photos that see them
  const all = s.points.filter(p => p.seen >= 3).map(p => p.X),
    cams0 = s.poses.map(p => (p ? { ...s.lens, R: rodrigues(p.r), t: p.t } : null)),
    onObject = all.map(X => {
      let inside = 0,
        seen = 0;
      cams0.forEach((c, i) => {
        if (!c) return;
        const [u, v] = project(c, X);
        if (!(u >= 0 && v >= 0 && u < w && v < h)) return;
        seen++;
        if (masks[i].m[Math.floor(v) * w + Math.floor(u)] === 1) inside++;
      });
      return seen >= 2 && inside >= seen * 0.7;
    }),
    good = all.filter((_, i) => onObject[i]),
    still = all.filter((_, i) => !onObject[i]);

  // Which way is up, and where the table is. Best: the table itself, if it has markings (a flat spread of spots
  // round the object, with every camera above it). Otherwise: the camera centres spread least in the up direction
  // (photos are taken all round, at a few heights), and the photos are held upright.
  const table = tableOf(still, C, mc);
  if (good.length < 8 && !table)
    throw new Error(
      'Too few markings could be found on the object or round it. Stand it on something patterned (newspaper, a cutting mat), or use the mat.',
    );
  // A plain object has no markings of its own: then where it is comes from where every photo looks (the point
  // nearest all the lines through the middles of its outlines), and its size from its outline alone.
  // spots on the table just in front of the object's foot fall inside its outline too: they aren't the object's
  if (table) {
    const reach = C.map(c => Math.hypot(c[0] - mc[0], c[1] - mc[1], c[2] - mc[2])).sort((a, b) => a - b)[C.length >> 1],
      lift = reach * 0.01,
      own = good.filter(X => table.n[0] * X[0] + table.n[1] * X[1] + table.n[2] * X[2] - table.d > lift);
    good.length = 0;
    good.push(...own);
  }
  const plain = good.length < 8;
  if (plain) {
    const mid = lookPoint(s.poses, s.lens, masks);
    if (!mid)
      throw new Error(
        "The object couldn't be found in the photos. Use a plain backdrop in a colour the object hasn't got.",
      );
    const dists = C.map(c => Math.hypot(c[0] - mid[0], c[1] - mid[1], c[2] - mid[2])).sort((a, b) => a - b),
      r = dists[dists.length >> 1] * 0.25;
    // a cloud of stand-in points filling a box round it, so the first carving has a box to work in
    good.length = 0;
    for (const dx of [-r, r])
      for (const dy of [-r, r]) for (const dz of [-r, r]) good.push([mid[0] + dx, mid[1] + dy, mid[2] + dz]);
  }
  let up: V3, guess: number;
  if (table) {
    up = table.n;
    guess = table.d;
  } else {
    const down = [0, 0, 0],
      cov = new Array(9).fill(0);
    for (const i of placedIdx) {
      const R = rodrigues(s.poses[i]!.r);
      for (let k = 0; k < 3; k++) down[k] += R[3 + k];
    }
    for (const c of C)
      for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) cov[a * 3 + b] += (c[a] - mc[a]) * (c[b] - mc[b]);
    const { V: ev } = svd(cov, 3, 3);
    up = [ev[2], ev[5], ev[8]];
    if (up[0] * down[0] + up[1] * down[1] + up[2] * down[2] > 0) up = [-up[0], -up[1], -up[2]];
    const zs = good.map(X => X[0] * up[0] + X[1] * up[1] + X[2] * up[2]).sort((a, b) => a - b);
    guess = zs[Math.floor(zs.length * 0.01)] ?? 0; // a first guess: the lowest well-seen markings
  }
  // a frame with z up, its origin on the floor under the object
  const ax = Math.abs(up[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0],
    e1 = norm3(cross3(ax as V3, up)),
    e2 = cross3(up, e1),
    Rf: M3 = [...e1, ...e2, ...up],
    cx = good.reduce((a, X) => a + X[0], 0) / good.length,
    cy = good.reduce((a, X) => a + X[1], 0) / good.length,
    cz = good.reduce((a, X) => a + X[2], 0) / good.length,
    dz = cx * up[0] + cy * up[1] + cz * up[2] - guess,
    origin: V3 = [cx - up[0] * dz, cy - up[1] * dz, cz - up[2] * dz];
  // cameras in the new frame (origin raised by z0, then scaled by k)
  const frame = (k: number, z0 = 0) =>
    s.poses.map(p => {
      if (!p) return null;
      const R = rodrigues(p.r),
        Rn = mul3(R, tr3(Rf)),
        o: V3 = [origin[0] + up[0] * z0, origin[1] + up[1] * z0, origin[2] + up[2] * z0],
        to = [0, 1, 2].map(r => R[r * 3] * o[0] + R[r * 3 + 1] * o[1] + R[r * 3 + 2] * o[2] + p.t[r]);
      return { ...s.lens, w, h, r: unrodrigues(Rn), t: to.map(x => x * k) as V3 } as Camera;
    });
  const pts = good.map(X => {
    const d = [X[0] - origin[0], X[1] - origin[1], X[2] - origin[2]];
    return [0, 1, 2].map(r => Rf[r * 3] * d[0] + Rf[r * 3 + 1] * d[1] + Rf[r * 3 + 2] * d[2]);
  });
  const span = (k: number) => {
    const v = pts.map(p => p[k]).sort((a, b) => a - b);
    return [v[Math.floor(v.length * 0.02)], v[Math.floor(v.length * 0.98)]];
  };
  const [x0, x1] = span(0),
    [y0, y1] = span(1),
    [, z1] = span(2),
    pad = Math.max(x1 - x0, y1 - y0, z1) * 0.35;
  // A first look with no floor at all: the solid hangs down below the real floor in a shallow point, because no
  // photo looks from underneath. Where the table really is comes from its shape (see floorOf).
  const cams1 = frame(1),
    views1 = outlinesWith(masks, cams1),
    big1 = Math.max(x1 - x0, y1 - y0, z1) + 2 * pad,
    rough = carve(
      views1,
      { min: [x0 - pad, y0 - pad, table ? 0 : -z1 - pad], max: [x1 + pad, y1 + pad, z1 + 2 * pad] },
      big1 / 100,
      table ? 0 : null,
    );
  if (!rough.tri.length)
    throw new Error(
      "The object couldn't be told apart from the background. Use a plain backdrop in a colour the object hasn't got.",
    );
  // with the table found, the floor is where it is; otherwise from the solid's shape
  const floor = table ? 0 : floorOf(rough, cams1, big1 / 100);
  // the size: the person's height over the height from the floor to the top. The solid's own top can sit a little
  // high on a flat top (photos only see outlines), so the highest well-seen markings are used when they're lower.
  const tops = pts.map(p => p[2]).sort((a, b) => a - b),
    hullTop = zOf(rough).reduce((a, b) => Math.max(a, b), -Infinity),
    marked = tops[Math.floor(tops.length * 0.997)] ?? hullTop,
    // markings well below the top mean a plain top (or only a few stray spots at the foot): then the top comes from
    // the solid's shape, as for a plain object
    top =
      plain || marked < floor + 0.8 * (hullTop - floor)
        ? topOf(rough, cams1, big1 / 100)
        : Math.min(hullTop, Math.max(marked, floor + 1e-9)),
    k = o.height! / Math.max(top - floor, 1e-9);
  const views = outlinesWith(masks, frame(k, floor)),
    box = around(rough, 0.08, 0, k, floor);
  // a flat top found under the low point the outlines leave on it: cut there
  if (top < hullTop - 1e-6) box.max[2] = o.height!;
  // the outline solid in the final frame, for the depth search
  const roughK: Mesh = {
      pos: Float32Array.from(rough.pos, (v, i) => (i % 3 === 2 ? (v - floor) * k : v * k)),
      tri: rough.tri,
    },
    say = depthSay(photos, frame(k, floor), masks, roughK, o, onProgress, (big1 / 50) * k);
  const mesh = fine(views, box, o, 0, onProgress, say);
  const placedCams = frame(k, floor);
  (globalThis as any).__scanCams = placedCams; // for the test bench only
  return finish(mesh, photos.length, placedCams, s.rms, s.lens.f);
}

/** The object's outline in each placed photo. */
function outlines(photos: RGBA[], cams: (Camera | null)[], mat: MatSpec | null, onProgress: Progress) {
  const out: { cam: Camera; mask: Mask }[] = [];
  photos.forEach((p, i) => {
    onProgress('Finding the object', i / photos.length);
    if (cams[i]) out.push({ cam: cams[i]!, mask: silhouette(p, cams[i], mat) });
  });
  return out;
}
const outlinesWith = (masks: Mask[], cams: (Camera | null)[]) =>
  masks.map((mask, i) => (cams[i] ? { cam: cams[i]!, mask } : null)).filter(Boolean) as { cam: Camera; mask: Mask }[];

/** A box round a mesh with a margin (a share of its size), its bottom on the floor; scaled by k. */
function around(m: Mesh, margin: number, floor: number, k = 1, shift = 0): Box {
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < m.pos.length; i += 3)
    for (let c = 0; c < 3; c++) {
      const v = (m.pos[i + c] - (c === 2 ? shift : 0)) * k;
      lo[c] = Math.min(lo[c], v);
      hi[c] = Math.max(hi[c], v);
    }
  const pad = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) * margin;
  return { min: [lo[0] - pad, lo[1] - pad, floor], max: [hi[0] + pad, hi[1] + pad, hi[2] + pad] };
}
const zOf = (m: Mesh) => {
  const z: number[] = [];
  for (let i = 2; i < m.pos.length; i += 3) z.push(m.pos[i]);
  return z;
};

/** How big the solid's level slice at height z is (mm²): its cut edges, added up the way a surveyor would. */
export function sliceArea(m: Mesh, z: number): number {
  let a = 0;
  const P = m.pos,
    T = m.tri;
  for (let t = 0; t < T.length; t += 3) {
    const v = [T[t], T[t + 1], T[t + 2]],
      cut: number[][] = [];
    for (let e = 0; e < 3; e++) {
      const p = v[e] * 3,
        q = v[(e + 1) % 3] * 3,
        zp = P[p + 2] - z,
        zq = P[q + 2] - z;
      if (zp < 0 !== zq < 0) {
        const f = zp / (zp - zq);
        cut.push([P[p] + (P[q] - P[p]) * f, P[p + 1] + (P[q + 1] - P[p + 1]) * f]);
      }
    }
    if (cut.length !== 2) continue;
    // which way this cut runs round the slice: the triangle faces outward, so its normal says
    const A = [P[v[0] * 3], P[v[0] * 3 + 1], P[v[0] * 3 + 2]],
      B = [P[v[1] * 3], P[v[1] * 3 + 1], P[v[1] * 3 + 2]],
      C = [P[v[2] * 3], P[v[2] * 3 + 1], P[v[2] * 3 + 2]],
      n = cross3([B[0] - A[0], B[1] - A[1], B[2] - A[2]], [C[0] - A[0], C[1] - A[1], C[2] - A[2]]);
    let [s0, s1] = cut;
    // going round counter-clockwise seen from above, the outside is on the right: (dy, -dx) points along n
    if ((s1[1] - s0[1]) * n[0] - (s1[0] - s0[0]) * n[1] < 0) [s0, s1] = [s1, s0];
    a += s0[0] * s1[1] - s1[0] * s0[1];
  }
  return Math.abs(a / 2);
}

/**
 * Where the table is, from a solid carved with no floor. Under the real floor no photo can see, so the solid goes on
 * down in a shallow point whose sides slope as steeply as the lowest photos look: each mm lower, the outline comes
 * in by about cot(lowest photo's angle above the table). Coming down from the widest level, the floor is where the
 * outline first starts coming in that fast. Real objects curve in more gently than that everywhere except right at a
 * point they stand on, so this finds the table under flat bottoms and round ones alike.
 */
export function floorOf(m: Mesh, cams: (Camera | null)[], cell: number): number {
  const z = zOf(m),
    lo = z.reduce((a, b) => Math.min(a, b), Infinity),
    hi = z.reduce((a, b) => Math.max(a, b), -Infinity),
    steps = Math.max(20, Math.ceil((hi - lo) / (cell / 2))),
    dz = (hi - lo) / steps,
    r: number[] = [];
  for (let i = 0; i <= steps; i++) r.push(Math.sqrt(sliceArea(m, lo + i * dz) / Math.PI));
  // the middle of the solid, and how low the lowest photos look at it
  let cx = 0,
    cy = 0,
    n = 0;
  for (let i = 0; i < m.pos.length; i += 3) {
    cx += m.pos[i];
    cy += m.pos[i + 1];
    n++;
  }
  cx /= n;
  cy /= n;
  // seen from the bottom of the solid, as the slope of the point under the floor is set by how the lowest photos
  // look down at the floor's edge
  const mid = lo,
    elev = cams
      .filter(Boolean)
      .map(c => {
        const R = rodrigues(c!.r),
          C = [0, 1, 2].map(k => -(R[k] * c!.t[0] + R[3 + k] * c!.t[1] + R[6 + k] * c!.t[2]));
        return Math.atan2(C[2] - mid, Math.hypot(C[0] - cx, C[1] - cy));
      })
      .sort((a, b) => a - b),
    low = Math.max(elev[Math.floor(elev.length * 0.1)] ?? 0.3, 0.05),
    fast = 0.85;
  let widest = 0;
  for (let i = 1; i <= steps; i++) if (r[i] > r[widest]) widest = i;
  const w = Math.max(1, Math.round(cell / dz)), // judge the slope over about one cell
    slope = (i: number) => (r[Math.min(steps, i)] - r[Math.max(0, i - w)]) / (w * dz),
    cone = 1 / Math.tan(low);
  for (let i = widest; i - w >= 0; i--)
    if (slope(i) > fast * cone) {
      // Where the point starts. A flat or straight-sided bottom meets it with a sudden bend (the sides above barely
      // came in): the table is there. A round bottom bends into it gradually, and then the real bottom is down at
      // its tip. In between, in between.
      const zc = lo + i * dz,
        above = slope(i + 2 * w) / cone,
        g = Math.max(0, Math.min(1, (above - 0.25) / 0.45));
      return zc - g * (zc - lo);
    }
  return lo;
}

/**
 * The true top of a solid carved from outlines. Over a flat top no photo sees down the middle edge-on, so the solid
 * comes out with a low point on it, whose sides slope as the photos nearest level with the top look at it: the
 * same test as floorOf, upside down. A round top has no such bend, and its highest point is kept.
 */
export function topOf(m: Mesh, cams: (Camera | null)[], cell: number): number {
  const z = zOf(m),
    lo = z.reduce((a, b) => Math.min(a, b), Infinity),
    hi = z.reduce((a, b) => Math.max(a, b), -Infinity),
    steps = Math.max(20, Math.ceil((hi - lo) / (cell / 2))),
    dz = (hi - lo) / steps,
    r: number[] = [];
  for (let i = 0; i <= steps; i++) r.push(Math.sqrt(sliceArea(m, lo + i * dz) / Math.PI));
  let cx = 0,
    cy = 0,
    n = 0;
  for (let i = 0; i < m.pos.length; i += 3) {
    cx += m.pos[i];
    cy += m.pos[i + 1];
    n++;
  }
  cx /= n;
  cy /= n;
  const elev = cams
      .filter(Boolean)
      .map(c => {
        const R = rodrigues(c!.r),
          C = [0, 1, 2].map(k => -(R[k] * c!.t[0] + R[3 + k] * c!.t[1] + R[6 + k] * c!.t[2]));
        return Math.abs(Math.atan2(C[2] - hi, Math.hypot(C[0] - cx, C[1] - cy)));
      })
      .sort((a, b) => a - b),
    low = Math.max(elev[Math.floor(elev.length * 0.1)] ?? 0.3, 0.05),
    cone = 1 / Math.tan(low);
  let widest = 0;
  for (let i = 1; i <= steps; i++) if (r[i] >= r[widest]) widest = i;
  const w = Math.max(1, Math.round(cell / dz)),
    slope = (i: number) => (r[Math.max(0, i)] - r[Math.min(steps, i + w)]) / (w * dz);
  for (let i = widest; i + w <= steps; i++)
    if (slope(i) > 0.85 * cone) {
      const zc = lo + i * dz,
        below = slope(i - 2 * w) / cone,
        g = Math.max(0, Math.min(1, (below - 0.25) / 0.45));
      return zc + g * (hi - zc);
    }
  return hi;
}

/**
 * What the photos' markings say about where the surface really is (depth maps), as an extra say for the carving:
 * space the photos saw through is taken away. hull: the solid carved from outlines, in the same space as cams.
 */
function depthSay(
  photos: RGBA[],
  cams: (Camera | null)[],
  masks: Mask[],
  hull: Mesh,
  o: ScanOptions,
  onProgress: Progress,
  ahead = 0,
) {
  if (o.depth === false || !hull.tri.length) return undefined;
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < hull.pos.length; i += 3)
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], hull.pos[i + k]);
      hi[k] = Math.max(hi[k], hull.pos[i + k]);
    }
  const size = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]),
    step = size / 250,
    maps = depthMaps(
      photos,
      cams,
      masks,
      hull,
      { behind: size * 0.7, step, ahead: Math.max(ahead, 2 * step), most: 48 },
      f => onProgress('Looking for hollows', f),
    );
  if (!maps.some(m => m.z.some(Number.isFinite))) return undefined;
  return depthValue(maps, step * 2 + size / o.detail, 2);
}

/** The fine pass: cells sized for the detail asked for. */
function fine(
  views: { cam: Camera; mask: Mask }[],
  box: Box,
  o: ScanOptions,
  floor: number,
  onProgress: Progress,
  also?: (x: number, y: number, z: number) => number,
) {
  const big = Math.max(box.max[0] - box.min[0], box.max[1] - box.min[1], box.max[2] - box.min[2]),
    mesh = carve(views, box, big / o.detail, floor, f => onProgress('Building the solid', f), also);
  if (o.smooth !== false) smooth(mesh, 4);
  return mesh;
}
function finish(mesh: Mesh, photos: number, cams: (Camera | null)[], rms: number, focal: number): ScanResult {
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < mesh.pos.length; i += 3)
    for (let c = 0; c < 3; c++) {
      lo[c] = Math.min(lo[c], mesh.pos[i + c]);
      hi[c] = Math.max(hi[c], mesh.pos[i + c]);
    }
  return {
    mesh,
    report: {
      photos,
      placed: cams.filter(Boolean).length,
      rms,
      focal,
      size: [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]],
      volume: volume(mesh),
      triangles: mesh.tri.length / 3,
      closed: watertight(mesh),
      left: cams.map((c, i) => (c ? -1 : i + 1)).filter(i => i > 0),
    },
  };
}
const norm3 = (a: V3): V3 => {
  const n = Math.hypot(...a);
  return [a[0] / n, a[1] / n, a[2] / n];
};
const cross3 = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const tr3 = (A: M3): M3 => [A[0], A[3], A[6], A[1], A[4], A[7], A[2], A[5], A[8]];
const mul3 = (A: M3, B: M3): M3 => {
  const o = new Array(9).fill(0);
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) o[i * 3 + j] += A[i * 3 + k] * B[k * 3 + j];
  return o;
};

/** Where to look for markings: everywhere but a band of `r` pixels either side of the object's outline. */
function awayFromEdge(m: Mask, r: number): Uint8Array {
  const { w, h } = m,
    edge = new Uint8Array(w * h);
  const inside = (i: number) => m.m[i] === 1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x,
        a = inside(i);
      if ((x + 1 < w && inside(i + 1) !== a) || (y + 1 < h && inside(i + w) !== a)) edge[i] = 1;
    }
  // spread the edge r pixels each way: along rows, then columns (counts in a sliding window)
  const tmp = new Uint8Array(w * h),
    out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    let c = 0;
    for (let x = -r; x < w + r; x++) {
      if (x + r < w && x + r >= 0) c += edge[y * w + x + r];
      if (x - r - 1 >= 0 && x - r - 1 < w) c -= edge[y * w + x - r - 1];
      if (x >= 0 && x < w) tmp[y * w + x] = c > 0 ? 1 : 0;
    }
  }
  for (let x = 0; x < w; x++) {
    let c = 0;
    for (let y = -r; y < h + r; y++) {
      if (y + r < h && y + r >= 0) c += tmp[(y + r) * w + x];
      if (y - r - 1 >= 0 && y - r - 1 < h) c -= tmp[(y - r - 1) * w + x];
      if (y >= 0 && y < h) out[y * w + x] = c > 0 ? 0 : 1;
    }
  }
  return out;
}

/**
 * The table, from the spots round the object: the flat plane most of them lie on, with every camera above it.
 * Returns its upward normal and height along it, or null if there's no such plane (a plain table).
 */
function tableOf(pts: V3[], cams: V3[], mid: V3): { n: V3; d: number } | null {
  if (pts.length < 30) return null;
  // how spread the spots are sets the tolerance (the scene has no true size yet)
  const c = [0, 1, 2].map(k => pts.reduce((a, p) => a + p[k], 0) / pts.length),
    spread = [...pts.map(p => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]))].sort((a, b) => a - b)[
      pts.length >> 1
    ],
    tol = spread * 0.01;
  let seed = 7;
  const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  let best: { n: V3; d: number; k: number } | null = null;
  for (let it = 0; it < 400; it++) {
    const [a, b, q] = [0, 1, 2].map(() => pts[Math.floor(rnd() * pts.length)]),
      n0 = cross3([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [q[0] - a[0], q[1] - a[1], q[2] - a[2]]),
      l = Math.hypot(...n0);
    if (l < 1e-12) continue;
    let n: V3 = [n0[0] / l, n0[1] / l, n0[2] / l];
    const side = (p: V3) => n[0] * (p[0] - a[0]) + n[1] * (p[1] - a[1]) + n[2] * (p[2] - a[2]);
    // every camera above the table: turn the normal to face them, and drop the plane if they're on both sides
    const cs = cams.map(side);
    if (cs.every(v => v < 0)) n = [-n[0], -n[1], -n[2]];
    else if (!cs.every(v => v > 0)) continue;
    let k = 0;
    for (const p of pts) if (Math.abs(n[0] * (p[0] - a[0]) + n[1] * (p[1] - a[1]) + n[2] * (p[2] - a[2])) < tol) k++;
    if (!best || k > best.k) best = { n, d: n[0] * a[0] + n[1] * a[1] + n[2] * a[2], k };
  }
  if (!best || best.k < Math.max(30, pts.length * 0.3)) return null;
  // refit to all that lie on it (least squares: the smallest spread direction of the inliers)
  const on = pts.filter(p => Math.abs(best!.n[0] * p[0] + best!.n[1] * p[1] + best!.n[2] * p[2] - best!.d) < tol),
    m = [0, 1, 2].map(k => on.reduce((a, p) => a + p[k], 0) / on.length),
    cov = new Array(9).fill(0);
  for (const p of on)
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) cov[a * 3 + b] += (p[a] - m[a]) * (p[b] - m[b]);
  const { V } = svd(cov, 3, 3);
  let n: V3 = [V[2], V[5], V[8]];
  if (n[0] * best.n[0] + n[1] * best.n[1] + n[2] * best.n[2] < 0) n = [-n[0], -n[1], -n[2]];
  // the object stands on it: the middle of the cameras is above it too
  if (n[0] * (mid[0] - m[0]) + n[1] * (mid[1] - m[1]) + n[2] * (mid[2] - m[2]) <= 0) return null;
  return { n, d: n[0] * m[0] + n[1] * m[1] + n[2] * m[2] };
}

/** The point nearest every line of sight through the middle of the object's outline in each photo. */
function lookPoint(poses: ({ r: V3; t: V3 } | null)[], lens: Lens, masks: Mask[]): V3 | null {
  const A = new Array(9).fill(0),
    b = [0, 0, 0];
  let n = 0;
  poses.forEach((p, i) => {
    if (!p) return;
    const m = masks[i];
    let sx = 0,
      sy = 0,
      c = 0;
    for (let y = 0; y < m.h; y += 2)
      for (let x = 0; x < m.w; x += 2)
        if (m.m[y * m.w + x] === 1) {
          sx += x;
          sy += y;
          c++;
        }
    if (!c) return;
    const R = rodrigues(p.r),
      dc = [(sx / c - lens.cx) / lens.f, (sy / c - lens.cy) / lens.f, 1],
      // the line: from the camera centre along Rᵀ dc
      o = [0, 1, 2].map(k => -(R[k] * p.t[0] + R[3 + k] * p.t[1] + R[6 + k] * p.t[2])),
      d0 = [0, 1, 2].map(k => R[k] * dc[0] + R[3 + k] * dc[1] + R[6 + k] * dc[2]),
      l = Math.hypot(d0[0], d0[1], d0[2]),
      d = d0.map(v => v / l);
    // (I − d dᵀ) x = (I − d dᵀ) o, summed over the lines
    for (let a = 0; a < 3; a++)
      for (let q = 0; q < 3; q++) {
        const M = (a === q ? 1 : 0) - d[a] * d[q];
        A[a * 3 + q] += M;
        b[a] += M * o[q];
      }
    n++;
  });
  if (n < 2) return null;
  const det = (m: number[]) =>
      m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6]),
    D = det(A);
  if (Math.abs(D) < 1e-12) return null;
  const col = (k: number) => A.map((v, i) => (i % 3 === k ? b[Math.floor(i / 3)] : v));
  return [det(col(0)) / D, det(col(1)) / D, det(col(2)) / D];
}

/** Two sets of markings as one. */
function joinFeatures(a: Features, b: Features): Features {
  const xy = new Float32Array((a.n + b.n) * 2),
    desc = new Float32Array((a.n + b.n) * 128);
  xy.set(a.xy.subarray(0, a.n * 2));
  xy.set(b.xy.subarray(0, b.n * 2), a.n * 2);
  desc.set(a.desc.subarray(0, a.n * 128));
  desc.set(b.desc.subarray(0, b.n * 128), a.n * 128);
  return { xy, desc, n: a.n + b.n };
}
