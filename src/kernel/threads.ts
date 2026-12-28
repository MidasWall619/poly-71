// Screw threads you can actually print and turn. ISO metric sizes, 60 degree flanks, with a gap for the printer.
// On screen and in STL they are real helices. In STEP files and drawings they become plain cylinders, as is usual in engineering.
import { wormSection } from './worm';
import type { Node } from '../shared/types';
/** size: [pitch, across-flats of nut, nut height, socket head width, socket key, clearance hole, countersink width, heat-set hole, heat-set depth] */
export const METRIC: Record<number, [number, number, number, number, number, number, number, number, number]> = {
  2: [0.4, 4, 1.6, 3.8, 1.5, 2.4, 4.4, 3.2, 4],
  2.5: [0.45, 5, 2, 4.5, 2, 2.9, 5.5, 3.6, 5],
  3: [0.5, 5.5, 2.4, 5.5, 2.5, 3.4, 6.7, 4, 6],
  4: [0.7, 7, 3.2, 7, 3, 4.5, 9, 5.6, 8.5],
  5: [0.8, 8, 4.7, 8.5, 4, 5.5, 11.2, 6.4, 10],
  6: [1, 10, 5.2, 10, 5, 6.6, 13.4, 8, 13],
  8: [1.25, 13, 6.8, 13, 6, 9, 17.9, 10.2, 14],
  10: [1.5, 16, 8.4, 16, 8, 11, 22.4, 12.5, 16],
  12: [1.75, 18, 10.8, 18, 10, 13.5, 26.9, 14.5, 18],
  16: [2, 24, 14.8, 24, 14, 17.5, 33.6, 19, 22],
  20: [2.5, 30, 18, 30, 17, 22, 40.3, 23, 26],
};
/**
 * Unified coarse (UNC) inch sizes, in mm, in the same columns as METRIC: [pitch, nut across flats, nut height,
 * socket head width, socket key, clearance hole, countersink width, heat-set hole, heat-set depth, major diameter].
 * Major diameters and threads per inch: ASME B1.1 (#4 0.112 in, 40 tpi; #6 0.138 in, 32 tpi; 1/4 in, 20 tpi;
 * 3/8 in, 16 tpi). Nuts: #4 and #6 machine screw nuts 1/4 and 5/16 in across, 3/32 and 7/64 in thick (ASME B18.6.3,
 * McMaster-Carr); 1/4-20 and 3/8-16 hex nuts 7/16 and 9/16 in across, 7/32 and 21/64 in thick (ASME B18.2.2, as
 * listed by Albany County Fasteners and Mutual Screw). Socket heads and keys: 0.183, 0.226, 0.375 and 0.562 in;
 * 3/32, 7/64, 3/16 and 5/16 in (ASME B18.3, Holo-Krome's catalogue). Clearance holes: free fit, drills #30, #25,
 * H and X (Fractory's imperial clearance chart). No countersinks or heat-set inserts in inch sizes here: NaN.
 */
const IN = 25.4;
export const UNC: Record<string, number[]> = {
  '4-40': [IN / 40, 0.25 * IN, (3 / 32) * IN, 0.183 * IN, (3 / 32) * IN, 0.1285 * IN, NaN, NaN, NaN, 0.112 * IN],
  '6-32': [IN / 32, (5 / 16) * IN, (7 / 64) * IN, 0.226 * IN, (7 / 64) * IN, 0.1495 * IN, NaN, NaN, NaN, 0.138 * IN],
  '1/4-20': [IN / 20, (7 / 16) * IN, (7 / 32) * IN, 0.375 * IN, (3 / 16) * IN, 0.266 * IN, NaN, NaN, NaN, 0.25 * IN],
  '3/8-16': [IN / 16, (9 / 16) * IN, (21 / 64) * IN, 0.562 * IN, (5 / 16) * IN, 0.397 * IN, NaN, NaN, NaN, 0.375 * IN],
};
/**
 * A thread part's settings with an inch size worked in: its size becomes the UNC major diameter (mm) and its pitch
 * the UNC pitch, and `row` carries the UNC table row. Metric settings come back as they are.
 */
export function withThread<T extends Record<string, any>>(p: T): T & { row?: number[] } {
  const u = UNC[p.unc as string];
  return u ? { ...p, m: u[9], pitch: u[0], row: u } : p;
}
/** The size table row for a thread part: UNC when it has an inch size, else metric. */
export const rowOf = (p: any) => (p.row as (typeof METRIC)[3]) ?? metric(+p.m);
/** Any size in between is worked out from its neighbours, so a 14.5 mm jar thread is fine too. */
export function metric(d: number) {
  const k = Object.keys(METRIC)
    .map(Number)
    .sort((a, b) => a - b);
  if (METRIC[d]) return METRIC[d];
  if (d <= k[0] || d >= k[k.length - 1]) {
    const e = d <= k[0] ? k[0] : k[k.length - 1];
    return METRIC[e].map(v => (v * d) / e) as (typeof METRIC)[3];
  }
  const i = k.findIndex(v => v > d),
    a = k[i - 1],
    b = k[i],
    t = (d - a) / (b - a);
  return METRIC[a].map((v, j) => v + (METRIC[b][j] - v) * t) as (typeof METRIC)[3];
}
/** True for parts with real screw threads (bolts, nuts, tapped holes, threaded rod). */
export const isThread = (node: Node) => ['bolt', 'nut', 'tap', 'rod', 'worm'].includes(node.type);
/** A thread's pitch (mm): the one set, or the ISO coarse pitch for its size. */
export const pitchOf = (p: any) => (+p.pitch > 0 ? +p.pitch : metric(+p.m)[0]);

/** A solid screw of outer radius r. Corners run along the helix, so the flanks are smooth and never cross. */
function screw(M: any, r: number, P: number, h: number): any {
  const depth = 0.54127 * P,
    N = Math.max(32, Math.min(128, Math.round(r * 9))),
    prof: [number, number][] = [
      [0, r],
      [P / 8, r],
      [P / 8 + (P * 5) / 16, r - depth],
      [P / 8 + (P * 9) / 16, r - depth],
    ],
    K = 4,
    turns = Math.ceil(h / P) + 3,
    v: number[] = [],
    t: number[] = [],
    rows = turns * K + 1,
    id = (i: number, j: number): number => (i === N ? id(0, j + K) : j * N + i);
  for (let j = 0; j < rows + K; j++)
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2,
        [z, R] = prof[j % K],
        Z = (Math.floor(j / K) - 1.5 + i / N) * P + z;
      v.push(R * Math.cos(a), R * Math.sin(a), Z);
    }
  for (let j = 0; j < rows - 1; j++)
    for (let i = 0; i < N; i++) {
      const a = id(i, j),
        b = id(i + 1, j),
        c = id(i + 1, j + 1),
        d = id(i, j + 1);
      t.push(a, b, c, a, c, d);
    }
  const rim = (j: number) => {
      const l: number[] = [];
      for (let i = 0; i < N; i++) l.push(id(i, j));
      for (let k = K; k > 0; k--) l.push(id(0, j + k));
      return l;
    },
    cap = (j: number, up: boolean) => {
      const l = rim(j),
        c = v.length / 3;
      v.push(0, 0, up ? (turns + 1) * P : -2.6 * P);
      l.forEach((a, i) => {
        const b = l[(i + 1) % l.length];
        up ? t.push(a, b, c) : t.push(b, a, c);
      });
    };
  cap(0, false);
  cap(rows - 1, true);
  const used = new Map<number, number>(),
    vv: number[] = [],
    tt = t.map(i => {
      let k = used.get(i);
      if (k === undefined) {
        used.set(i, (k = vv.length / 3));
        vv.push(v[i * 3], v[i * 3 + 1], v[i * 3 + 2]);
      }
      return k;
    }),
    m = new M.Manifold(
      new M.Mesh({ numProp: 3, vertProperties: Float32Array.from(vv), triVerts: Uint32Array.from(tt) }),
    );
  if (m.status() !== 'NoError') throw new Error('That thread could not be made with these numbers.');
  return (m.volume() < 0 ? m.mirror([0, 0, 1]) : m).trimByPlane([0, 0, 1], 0).trimByPlane([0, 0, -1], -h);
}
const hex = (M: any, flats: number, h: number) =>
  M.Manifold.cylinder(h, flats / Math.sqrt(3), flats / Math.sqrt(3), 6).rotate([0, 0, 30]);
const round = (M: any, r0: number, r1: number, h: number) => M.Manifold.cylinder(h, r0, r1, 72);
const need = (v: any, what: string) => {
  if (!(+v > 0)) throw new Error(`${what} must be more than zero.`);
  return +v;
};
const circle = (r: number, n: number) =>
  Array.from(
    { length: n },
    (_, i) => [r * Math.cos((i / n) * 2 * Math.PI), r * Math.sin((i / n) * 2 * Math.PI)] as [number, number],
  );
/**
 * What a threaded hole cuts away: an ISO thread of size d and pitch P, h long from z = 0, with lead-in chamfers at
 * both ends. The gap widens it for printing, never by more than 15% of the pitch.
 */
export function tapTool(M: any, d: number, P: number, gap: number, h: number): any {
  const g = Math.min(gap, P * 0.15),
    r = d / 2 + g,
    lead = Math.min(0.54127 * P * 1.1, h / 3);
  return M.Manifold.union([
    screw(M, r, P, h),
    round(M, r, r - lead, lead),
    round(M, r - lead, r + 0.02, lead).translate([0, 0, h - lead]),
  ]);
}
/** Small screws have shallow threads, so the gap is never allowed to swallow more than a third of one. */
export function threadBody(M: any, node: Node): any {
  if (node.type === 'worm') {
    // the worm's cross-section twisted along it, in steps of 3° (on a 20 mm worm, the facets are never more than 0.004 mm off)
    const w = wormSection(node.params),
      sec = new M.CrossSection(w.bore > 0 ? [w.pts, circle(w.bore, 96).reverse()] : [w.pts]);
    return M.Manifold.extrude(sec, w.L, Math.ceil(Math.abs(w.twist) / 3), w.twist);
  }
  const p = withThread(node.params),
    d = need(p.m, 'Size'),
    T = rowOf(p),
    P = pitchOf(p),
    g = Math.min(+p.gap || 0, P * 0.15),
    h = need(p.h, node.type === 'nut' ? 'Height' : 'Length'),
    dp = 0.54127 * P;
  if (P * 0.62 > d / 2) throw new Error('The thread is too coarse for this size. Use a smaller pitch.');
  if (node.type === 'tap') return tapTool(M, d, P, g, h);
  if (node.type === 'nut') {
    const f = +p.flats > 0 ? +p.flats : T[1],
      body =
        p.style === 'ring'
          ? round(M, f / 2, f / 2, h)
          : p.style === 'plate'
            ? M.Manifold.cube([f, f, h]).translate([-f / 2, -f / 2, 0])
            : p.style === 'round'
              ? round(M, f * 0.72, f * 0.72, h)
              : p.style === 'wing'
                ? M.Manifold.union([
                    round(M, f * 0.62, f * 0.62, h),
                    ...[0, 180].map(a =>
                      M.Manifold.hull([
                        M.Manifold.cylinder(h * 0.9, f * 0.18, f * 0.18, 24).translate([f * 1.35, 0, 0]),
                        M.Manifold.cylinder(h * 1.7, f * 0.16, f * 0.16, 24).translate([f * 1.35, 0, 0]),
                        M.Manifold.cube([f * 0.2, f * 0.34, h * 0.9]).translate([f * 0.4, -f * 0.17, 0]),
                      ]).rotate([0, 0, a]),
                    ),
                  ])
                : hex(M, f, h).intersect(
                    M.Manifold.union([
                      round(M, f * 0.5, f * 0.62, h * 0.16),
                      round(M, f * 0.62, f * 0.62, h * 0.68).translate([0, 0, h * 0.16]),
                      round(M, f * 0.62, f * 0.5, h * 0.16).translate([0, 0, h * 0.84]),
                    ]),
                  );
    if ((p.style === 'ring' || p.style === 'plate') && !(+p.flats > 0))
      throw new Error(p.style === 'ring' ? 'Set how wide the ring is.' : 'Set how wide the plate is.');
    if (f / 2 < d / 2 + g + 0.6) throw new Error('The nut is too small for its thread.');
    const r = d / 2 + g,
      lead = Math.min(dp * 1.1, h / 3);
    return M.Manifold.difference([
      body,
      screw(M, r, P, h),
      round(M, r, r - lead, lead),
      round(M, r - lead, r, lead).translate([0, 0, h - lead]),
    ]);
  }
  const r = d / 2 - g,
    s = screw(M, r, P, h),
    lead = Math.min(dp * 1.15, h / 3),
    tip = M.Manifold.union([
      round(M, r - lead, r + 0.01, lead),
      round(M, r + 0.01, r + 0.01, h - lead).translate([0, 0, lead]),
    ]),
    shank = s.intersect(tip);
  if (node.type === 'rod' || p.head === 'none')
    return s.intersect(
      M.Manifold.union([
        round(M, r - lead, r + 0.01, lead),
        round(M, r + 0.01, r + 0.01, h - lead * 2).translate([0, 0, lead]),
        round(M, r + 0.01, r - lead, lead).translate([0, 0, h - lead]),
      ]),
    );
  const key = (z: number, deep: number) => hex(M, T[4] + 0.15, deep).translate([0, 0, z]),
    H = p.head;
  let top: any; // the head sits above the shank
  if (H === 'hex') {
    const k = d * 0.65;
    top = hex(M, T[1], k)
      .intersect(
        M.Manifold.union([
          round(M, T[1] * 0.62, T[1] * 0.62, k * 0.75),
          round(M, T[1] * 0.62, T[1] * 0.5, k * 0.25).translate([0, 0, k * 0.75]),
        ]),
      )
      .translate([0, 0, h]);
  } else if (H === 'dome') {
    const R = T[3] * 0.56,
      k = d * 0.6;
    top = M.Manifold.sphere(R, 72)
      .scale([1, 1, k / R])
      .trimByPlane([0, 0, 1], 0)
      .translate([0, 0, h])
      .subtract(key(h + k * 0.35, k));
  } else if (H === 'flat') {
    const R = T[6] / 2 - 0.2,
      k = R - r * 0.98;
    top = round(M, r * 0.98, R, k).translate([0, 0, h - k]);
    return shank
      .add(top)
      .add(round(M, r - dp * 0.98, r - dp * 0.98, k).translate([0, 0, h - k]))
      .subtract(key(h - k * 0.7, k));
  } else if (H === 'thumb') {
    const R = Math.max(T[3] * 0.95, 6),
      k = Math.max(d * 0.9, 4);
    let c = round(M, R, R, k);
    c = M.Manifold.difference([
      c,
      ...Array.from({ length: 14 }, (_, i) =>
        M.Manifold.cylinder(k + 2, R * 0.11, R * 0.11, 16)
          .translate([R * 1.02, 0, -1])
          .rotate([0, 0, (i * 360) / 14]),
      ),
    ]);
    top = c.translate([0, 0, h]);
  } else {
    const k = d;
    top = round(M, T[3] / 2, T[3] / 2, k * 0.94)
      .add(round(M, T[3] / 2, T[3] / 2 - k * 0.06, k * 0.06).translate([0, 0, k * 0.94]))
      .translate([0, 0, h])
      .subtract(key(h + k * 0.5, k));
  }
  return shank
    .add(top)
    .add(round(M, r - dp * 0.98, r - dp * 0.98, Math.min(0.4, h / 4)).translate([0, 0, h - Math.min(0.4, h / 4)]));
}
