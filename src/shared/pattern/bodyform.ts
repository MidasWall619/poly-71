// A body form from your own measurements, to make sewing patterns on: torso, arms, legs and head as separate smooth
// pieces. Every circumference is matched exactly at the height you measured it; between them the shape changes
// smoothly. The cross-sections are rounded rectangles (wider than deep) whose proportions are settings, not
// measurements. A form like this fits as well as the tape measure, and no better: for an exact fit, scan yourself or a
// duct-tape dummy with Photos to 3D and make the pattern on the scan.
//
// Standing on the floor at z = 0, facing −y, your left towards +x. Millimetres.
import type { SeamPlan, Surface, V3 } from './flatten';

export interface Body {
  chest: number;
  waist: number;
  hips: number;
  neck: number;
  shoulders: number;
  armhole: number;
  upperArm: number;
  elbow: number;
  wrist: number;
  shoulderToElbow: number;
  armLength: number;
  thigh: number;
  knee: number;
  calf: number;
  ankle: number;
  crotchHeight: number;
  hipHeight: number;
  waistHeight: number;
  chestHeight: number;
  shoulderHeight: number;
  neckHeight: number;
  kneeHeight: number;
  ankleHeight: number;
  head: number;
  headHeight: number;
}
export type BodyPiece = 'torso' | 'armL' | 'armR' | 'legL' | 'legR' | 'head';
/** Every measurement: its key, its name, and how to take it. */
export const BODY_MEASURES: [keyof Body, string, string][] = [
  ['chest', 'Chest', 'Round the fullest part, under the arms'],
  ['waist', 'Waist', 'Round the narrowest part'],
  ['hips', 'Hips', 'Round the fullest part of the seat'],
  ['neck', 'Neck', 'Round the base of the neck'],
  ['shoulders', 'Shoulders', 'Across the back, from one shoulder tip to the other'],
  ['armhole', 'Armhole', 'Round the top of the arm, over the shoulder tip and under the arm'],
  ['upperArm', 'Upper arm', 'Round the fullest part above the elbow'],
  ['elbow', 'Elbow', 'Round the elbow, arm straight'],
  ['wrist', 'Wrist', 'Round the wrist'],
  ['shoulderToElbow', 'Shoulder to elbow', 'From the shoulder tip to the elbow, arm hanging'],
  ['armLength', 'Arm length', 'From the shoulder tip to the wrist, arm hanging'],
  ['thigh', 'Thigh', 'Round the top of the leg'],
  ['knee', 'Knee', 'Round the knee'],
  ['calf', 'Calf', 'Round the fullest part of the calf'],
  ['ankle', 'Ankle', 'Round the ankle'],
  ['crotchHeight', 'Crotch height', 'Floor to crotch (the inside leg)'],
  ['hipHeight', 'Hip height', 'Floor to where you measured the hips'],
  ['waistHeight', 'Waist height', 'Floor to where you measured the waist'],
  ['chestHeight', 'Chest height', 'Floor to where you measured the chest'],
  ['shoulderHeight', 'Shoulder height', 'Floor to the shoulder tip'],
  ['neckHeight', 'Neck height', 'Floor to the base of the neck, at the side'],
  ['kneeHeight', 'Knee height', 'Floor to the middle of the knee'],
  ['ankleHeight', 'Ankle height', 'Floor to the ankle bone'],
  ['head', 'Head', 'Round the head, over the brow and the back'],
  ['headHeight', 'Head height', 'From the chin to the top of the head'],
];
/**
 * Only so a new body form part has something in its settings before the measurements are typed in (the Body form
 * window always asks for them). Not anyone's real size.
 */
export const BODY_EXAMPLE: Body = {
  chest: 960,
  waist: 820,
  hips: 1000,
  neck: 380,
  shoulders: 440,
  armhole: 440,
  upperArm: 300,
  elbow: 260,
  wrist: 170,
  shoulderToElbow: 340,
  armLength: 600,
  thigh: 560,
  knee: 380,
  calf: 360,
  ankle: 240,
  crotchHeight: 800,
  hipHeight: 900,
  waistHeight: 1050,
  chestHeight: 1250,
  shoulderHeight: 1420,
  neckHeight: 1470,
  kneeHeight: 480,
  ankleHeight: 80,
  head: 570,
  headHeight: 230,
};
/** Which measurements shape each piece. */
export const BODY_USES: Record<BodyPiece, (keyof Body)[]> = {
  torso: [
    'chest',
    'waist',
    'hips',
    'neck',
    'shoulders',
    'crotchHeight',
    'hipHeight',
    'waistHeight',
    'chestHeight',
    'shoulderHeight',
    'neckHeight',
  ],
  armL: ['shoulders', 'armhole', 'upperArm', 'elbow', 'wrist', 'shoulderToElbow', 'armLength', 'shoulderHeight'],
  armR: ['shoulders', 'armhole', 'upperArm', 'elbow', 'wrist', 'shoulderToElbow', 'armLength', 'shoulderHeight'],
  legL: ['thigh', 'knee', 'calf', 'ankle', 'crotchHeight', 'kneeHeight', 'ankleHeight'],
  legR: ['thigh', 'knee', 'calf', 'ankle', 'crotchHeight', 'kneeHeight', 'ankleHeight'],
  head: ['head', 'headHeight', 'neckHeight'],
};
/** Shape settings (not measurements): how much wider than deep each part is. */
export const BODY_SHAPE = { torso: 1.4, limb: 1.1, head: 0.82, roundness: 2.6 };
export const BODY_PIECES: { k: BodyPiece; name: string }[] = [
  { k: 'torso', name: 'Torso' },
  { k: 'armL', name: 'Left arm' },
  { k: 'armR', name: 'Right arm' },
  { k: 'legL', name: 'Left leg' },
  { k: 'legR', name: 'Right leg' },
  { k: 'head', name: 'Head' },
];

/** Checks the numbers make a body: everything positive, and the heights in order. Returns a problem, or null. */
export function bodyProblem(b: Body): string | null {
  for (const [k, name] of BODY_MEASURES) if (!(+b[k] > 0)) return `${name} needs a measurement.`;
  const order: [keyof Body, string][] = [
    ['ankleHeight', 'ankle'],
    ['kneeHeight', 'knee'],
    ['crotchHeight', 'crotch'],
    ['hipHeight', 'hip'],
    ['waistHeight', 'waist'],
    ['chestHeight', 'chest'],
    ['shoulderHeight', 'shoulder'],
    ['neckHeight', 'neck'],
  ];
  for (let i = 1; i < order.length; i++)
    if (!(b[order[i][0]] > b[order[i - 1][0]]))
      return `The ${order[i][1]} height has to be above the ${order[i - 1][1]} height.`;
  if (b.shoulderToElbow >= b.armLength) return 'Shoulder to elbow has to be less than the whole arm length.';
  if (b.armLength >= b.shoulderHeight) return 'The arm is longer than the shoulder is high.';
  return null;
}

// ---------- rings ----------
/** A rounded-rectangle ring (superellipse) with half-width a, half-depth b, M points, counter-clockwise from +x. */
function ring(a: number, b: number, e: number, M: number): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < M; i++) {
    const t = (2 * Math.PI * i) / M,
      c = Math.cos(t),
      s = Math.sin(t);
    out.push([a * Math.sign(c) * Math.abs(c) ** (2 / e), b * Math.sign(s) * Math.abs(s) ** (2 / e)]);
  }
  return out;
}
function perimeter(r: [number, number][]) {
  let p = 0;
  for (let i = 0; i < r.length; i++) {
    const a = r[i],
      b = r[(i + 1) % r.length];
    p += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  return p;
}
/** Half-width and half-depth for a ring of this circumference, wider than deep by `aspect`. */
function sized(C: number, aspect: number, e: number): [number, number] {
  const unitP = perimeter(ring(aspect, 1, e, 720));
  return [(aspect * C) / unitP, C / unitP];
}
/** Smooth values through (z, v) points: monotone cubic (it never overshoots between measurements). */
function smoothThrough(zs: number[], vs: number[]) {
  const n = zs.length,
    d = zs.slice(1).map((z, i) => (vs[i + 1] - vs[i]) / (z - zs[i])),
    m = zs.map((_, i) => (i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2));
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) {
      m[i] = m[i + 1] = 0;
      continue;
    }
    const a = m[i] / d[i],
      b = m[i + 1] / d[i],
      h = a * a + b * b;
    if (h > 9) {
      const t = 3 / Math.sqrt(h);
      m[i] = t * a * d[i];
      m[i + 1] = t * b * d[i];
    }
  }
  return (z: number) => {
    let i = 0;
    while (i < n - 2 && z > zs[i + 1]) i++;
    const h = zs[i + 1] - zs[i],
      t = Math.max(0, Math.min(1, (z - zs[i]) / h)),
      t2 = t * t,
      t3 = t2 * t;
    return (
      (2 * t3 - 3 * t2 + 1) * vs[i] +
      (t3 - 2 * t2 + t) * h * m[i] +
      (-2 * t3 + 3 * t2) * vs[i + 1] +
      (t3 - t2) * h * m[i + 1]
    );
  };
}

/** A closed tube: rings (half-width, half-depth) at heights, centred on (cx, cy), flat ends. */
function tube(
  levels: { z: number; a: number; b: number }[],
  cx: number,
  cy: number,
  e: number,
  step = 8,
  M = 72,
): Surface {
  const zs = levels.map(l => l.z),
    A = smoothThrough(
      zs,
      levels.map(l => l.a),
    ),
    B = smoothThrough(
      zs,
      levels.map(l => l.b),
    ),
    z0 = zs[0],
    z1 = zs[zs.length - 1],
    K = Math.max(2, Math.ceil((z1 - z0) / step)),
    rows: number[] = [];
  // rows at every measured height exactly, and evenly between
  for (let k = 0; k <= K; k++) rows.push(z0 + ((z1 - z0) * k) / K);
  for (const z of zs) if (!rows.some(r => Math.abs(r - z) < 1e-6)) rows.push(z);
  rows.sort((a, b) => a - b);
  const pos: number[] = [],
    tri: number[] = [];
  rows.forEach(z => {
    for (const [x, y] of ring(A(z), B(z), e, M)) pos.push(cx + x, cy + y, z);
  });
  for (let j = 0; j < rows.length - 1; j++)
    for (let i = 0; i < M; i++) {
      const a = j * M + i,
        b = j * M + ((i + 1) % M),
        c = (j + 1) * M + i,
        d = (j + 1) * M + ((i + 1) % M);
      tri.push(a, b, d, a, d, c);
    }
  const bot = pos.length / 3,
    top = bot + 1,
    last = (rows.length - 1) * M;
  pos.push(cx, cy, z0, cx, cy, z1);
  for (let i = 0; i < M; i++) {
    tri.push(bot, (i + 1) % M, i);
    tri.push(top, last + i, last + ((i + 1) % M));
  }
  return { pos, tri };
}

/** One piece of the body form, standing where it belongs. */
export function bodyPiece(piece: BodyPiece, b: Body): Surface {
  const e = BODY_SHAPE.roundness;
  if (piece === 'torso') {
    const S = (C: number, asp: number) => sized(C, asp, e),
      chest = S(b.chest, BODY_SHAPE.torso),
      lv = [
        { z: b.crotchHeight, c: S(b.hips, BODY_SHAPE.torso) },
        { z: b.hipHeight, c: S(b.hips, BODY_SHAPE.torso) },
        { z: b.waistHeight, c: S(b.waist, BODY_SHAPE.torso) },
        { z: b.chestHeight, c: chest },
        // at the shoulder tips: as wide as the shoulders, a little less deep than the chest
        { z: b.shoulderHeight, c: [b.shoulders / 2, chest[1] * 0.8] as [number, number] },
        { z: b.neckHeight, c: S(b.neck, 1.1) },
      ];
    return tube(
      lv.map(l => ({ z: l.z, a: l.c[0], b: l.c[1] })),
      0,
      0,
      e,
    );
  }
  if (piece === 'armL' || piece === 'armR') {
    const S = (C: number) => sized(C, BODY_SHAPE.limb, 2.2),
      top = b.shoulderHeight,
      x = (piece === 'armL' ? 1 : -1) * (b.shoulders / 2 + S(b.armhole)[0] * 0.2),
      lv = [
        { z: top - b.armLength, c: S(b.wrist) },
        { z: top - b.shoulderToElbow, c: S(b.elbow) },
        { z: top - b.shoulderToElbow / 2, c: S(b.upperArm) },
        { z: top, c: S(b.armhole) },
      ];
    return tube(
      lv.map(l => ({ z: l.z, a: l.c[1], b: l.c[0] })),
      x,
      0,
      2.2,
    );
  }
  if (piece === 'legL' || piece === 'legR') {
    const S = (C: number) => sized(C, BODY_SHAPE.limb, 2.2),
      x = (piece === 'legL' ? 1 : -1) * S(b.thigh)[0],
      lv = [
        { z: b.ankleHeight, c: S(b.ankle) },
        { z: b.kneeHeight - (b.kneeHeight - b.ankleHeight) / 3, c: S(b.calf) },
        { z: b.kneeHeight, c: S(b.knee) },
        { z: b.crotchHeight, c: S(b.thigh) },
      ];
    return tube(
      lv.map(l => ({ z: l.z, a: l.c[0], b: l.c[1] })),
      x,
      0,
      2.2,
    );
  }
  // the head: an egg as round as your head and as tall, from the chin at neck height
  const ratio = BODY_SHAPE.head,
    unitP = perimeter(ring(ratio, 1, 2, 720)),
    hy = b.head / unitP,
    hx = ratio * hy,
    hz = b.headHeight / 2,
    cz = b.neckHeight + hz * 0.9,
    U = 64,
    V = 40,
    pos: number[] = [],
    tri: number[] = [];
  pos.push(0, 0, cz + hz);
  for (let j = 1; j < V; j++)
    for (let i = 0; i < U; i++) {
      const th = (Math.PI * j) / V,
        ph = (2 * Math.PI * i) / U;
      pos.push(hx * Math.sin(th) * Math.cos(ph), hy * Math.sin(th) * Math.sin(ph), cz + hz * Math.cos(th));
    }
  pos.push(0, 0, cz - hz);
  const id = (i: number, j: number) => (j === 0 ? 0 : j === V ? (V - 1) * U + 1 : (j - 1) * U + 1 + (i % U));
  for (let j = 0; j < V; j++)
    for (let i = 0; i < U; i++) {
      const a = id(i, j),
        c = id(i + 1, j),
        d = id(i, j + 1),
        f = id(i + 1, j + 1);
      if (j > 0) tri.push(a, d, c);
      if (j < V - 1) tri.push(c, d, f);
    }
  return { pos, tri };
}

/** The usual seams for a piece, in the same space as bodyPiece. */
export function bodySeams(piece: BodyPiece, b: Body, s: Surface): SeamPlan {
  const lo: V3 = [Infinity, Infinity, Infinity],
    hi: V3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < s.pos.length; i += 3)
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], s.pos[i + k]);
      hi[k] = Math.max(hi[k], s.pos[i + k]);
    }
  const c: V3 = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2],
    ends = (gap: number) => [
      { p: [c[0], c[1], lo[2] + gap] as V3, n: [0, 0, -1] as V3, name: 'bottom opening' },
      { p: [c[0], c[1], hi[2] - gap] as V3, n: [0, 0, 1] as V3, name: 'top opening' },
    ];
  if (piece === 'torso')
    return {
      planes: [
        { p: c, n: [1, 0, 0], name: 'centre front and back' },
        { p: c, n: [0, 1, 0], name: 'side seams' },
      ],
      lines: [],
      open: [...ends(0.5), ...armholes(s, b, c)],
      skip: [],
    };
  if (piece === 'head')
    return {
      planes: [
        { p: c, n: [1, 0, 0], name: 'centre' },
        { p: c, n: [0, 1, 0], name: 'front and back' },
      ],
      lines: [],
      open: [{ p: [c[0], c[1], lo[2] + (hi[2] - lo[2]) * 0.12], n: [0, 0, -1], name: 'neck opening' }],
      skip: [],
    };
  // arms and legs: one seam down the inside (the side facing the body's middle), ends open
  const inner = piece === 'armL' || piece === 'legL' ? -1 : 1,
    line: V3[] = [];
  for (let k = 0; k <= 8; k++) {
    const z = lo[2] + ((hi[2] - lo[2]) * k) / 8;
    // the surface's innermost point at this height
    let best: V3 = [c[0], c[1], z],
      bx = -Infinity;
    for (let i = 0; i < s.pos.length; i += 3)
      if (Math.abs(s.pos[i + 2] - z) < 6 && Math.abs(s.pos[i + 1] - c[1]) < 4 && s.pos[i] * inner > bx) {
        bx = s.pos[i] * inner;
        best = [s.pos[i], s.pos[i + 1], s.pos[i + 2]];
      }
    line.push(best);
  }
  return { planes: [], lines: [line], open: ends(0.5), skip: [] };
}

/**
 * Armholes in the torso: a cut each side, placed so the opening it leaves is as long round as the armhole
 * measurement (or as near as the torso allows).
 */
function armholes(s: Surface, b: Body, c: V3) {
  const round = (x: number) => {
    // length of the torso's outline where the plane at x cuts it
    let L = 0;
    for (let t = 0; t < s.tri.length; t += 3) {
      const v = [s.tri[t], s.tri[t + 1], s.tri[t + 2]].map(i => [s.pos[i * 3], s.pos[i * 3 + 1], s.pos[i * 3 + 2]]),
        d = v.map(p => p[0] - x),
        pts: number[][] = [];
      for (let e = 0; e < 3; e++) {
        const a = d[e],
          q = d[(e + 1) % 3];
        if (a < 0 !== q < 0) {
          const f = a / (a - q),
            A = v[e],
            B = v[(e + 1) % 3];
          pts.push([A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f, A[2] + (B[2] - A[2]) * f]);
        }
      }
      if (pts.length === 2) L += Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1], pts[1][2] - pts[0][2]);
    }
    return L;
  };
  let lo = 0,
    hi = b.shoulders / 2;
  // the further out, the smaller the opening
  for (let it = 0; it < 40; it++) {
    const mid = (lo + hi) / 2;
    if (round(c[0] + mid) > b.armhole) lo = mid;
    else hi = mid;
  }
  const x = (lo + hi) / 2;
  return [
    { p: [c[0] + x, c[1], c[2]] as V3, n: [1, 0, 0] as V3, name: 'left armhole' },
    { p: [c[0] - x, c[1], c[2]] as V3, n: [-1, 0, 0] as V3, name: 'right armhole' },
  ];
}
