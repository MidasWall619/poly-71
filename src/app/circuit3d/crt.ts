// Cathode ray tubes in 3D: the CRT list (sizes, deflection, phosphor), and the bulb, neck, gun, base and yoke.
import { wire, revolve, newMesh, cyl, M } from '../tube3d';
import type { V3 } from '../../shared/types';
import { norm } from './catalog';
import { cradlePiece } from './geometry';
import type { CPart } from '../servicemanual';
import { Piece, TIN } from './kit';
import { axial, box, addPlaced } from './mesh';

// ---------- cathode ray tubes and their yokes ----------

export interface CrtSpec {
  d: number;
  rect: boolean;
  len: number;
  neck: number;
  ang: number;
  mag: boolean;
  ph: string;
  year: number;
  ion?: boolean;
  focus?: boolean;
  color?: boolean;
  metal?: boolean;
  guess?: boolean;
}
/** Approximate envelope sizes in millimetres. Face size is the diameter (round) or diagonal (rectangular). */

export const CRT: Record<string, CrtSpec> = {
  '913': { d: 25, rect: false, len: 110, neck: 25, ang: 20, mag: false, ph: 'P1', year: 1937, metal: true },
  '902': { d: 51, rect: false, len: 185, neck: 30, ang: 20, mag: false, ph: 'P1', year: 1938 },
  '2AP1': { d: 51, rect: false, len: 190, neck: 32, ang: 20, mag: false, ph: 'P1', year: 1940 },
  '3BP1': { d: 76, rect: false, len: 255, neck: 38, ang: 22, mag: false, ph: 'P1', year: 1940 },
  '3RP1': { d: 76, rect: false, len: 260, neck: 30, ang: 22, mag: false, ph: 'P1', year: 1952 },
  'DG7-32': { d: 70, rect: false, len: 180, neck: 30, ang: 22, mag: false, ph: 'P1', year: 1955 },
  '5BP1': { d: 127, rect: false, len: 420, neck: 50, ang: 24, mag: false, ph: 'P1', year: 1939 },
  '5CP1': { d: 127, rect: false, len: 420, neck: 50, ang: 24, mag: false, ph: 'P1', year: 1943 },
  '5UP1': { d: 127, rect: false, len: 420, neck: 50, ang: 24, mag: false, ph: 'P1', year: 1946 },
  '5ADP1': { d: 127, rect: false, len: 430, neck: 50, ang: 24, mag: false, ph: 'P1', year: 1955 },
  '5FP7': { d: 127, rect: false, len: 400, neck: 36, ang: 50, mag: true, ph: 'P7', year: 1943 },
  '7BP7': { d: 178, rect: false, len: 400, neck: 36, ang: 50, mag: true, ph: 'P7', year: 1944 },
  '12DP7': { d: 305, rect: false, len: 530, neck: 36, ang: 50, mag: true, ph: 'P7', year: 1945 },
  '7JP4': { d: 178, rect: false, len: 340, neck: 36, ang: 50, mag: true, ph: 'P4', year: 1948, ion: true },
  '10BP4': {
    d: 254,
    rect: false,
    len: 450,
    neck: 36,
    ang: 50,
    mag: true,
    ph: 'P4',
    year: 1946,
    ion: true,
    focus: true,
  },
  '12LP4': {
    d: 305,
    rect: false,
    len: 470,
    neck: 36,
    ang: 54,
    mag: true,
    ph: 'P4',
    year: 1949,
    ion: true,
    focus: true,
  },
  '16AP4': {
    d: 406,
    rect: false,
    len: 560,
    neck: 36,
    ang: 70,
    mag: true,
    ph: 'P4',
    year: 1950,
    ion: true,
    metal: true,
  },
  '17BP4': { d: 432, rect: true, len: 490, neck: 36, ang: 70, mag: true, ph: 'P4', year: 1951, ion: true },
  '15GP22': { d: 381, rect: false, len: 660, neck: 51, ang: 45, mag: true, ph: 'P22', year: 1954, color: true },
  '21AXP22': { d: 533, rect: false, len: 640, neck: 36, ang: 70, mag: true, ph: 'P22', year: 1956, color: true },
  '21in 90° black-and-white (late 1950s)': {
    d: 533,
    rect: true,
    len: 470,
    neck: 29,
    ang: 90,
    mag: true,
    ph: 'P4',
    year: 1957,
  },
  '19in 114° black-and-white (1960s)': {
    d: 483,
    rect: true,
    len: 300,
    neck: 28.6,
    ang: 114,
    mag: true,
    ph: 'P4',
    year: 1962,
  },
  '25in 90° shadow-mask colour (1960s)': {
    d: 635,
    rect: true,
    len: 520,
    neck: 36.5,
    ang: 90,
    mag: true,
    ph: 'P22',
    year: 1965,
    color: true,
  },
  'Trinitron 13in (1968)': {
    d: 330,
    rect: true,
    len: 340,
    neck: 29,
    ang: 90,
    mag: true,
    ph: 'P22',
    year: 1968,
    color: true,
  },
  '20in 110° in-line colour (1970s)': {
    d: 508,
    rect: true,
    len: 380,
    neck: 29,
    ang: 110,
    mag: true,
    ph: 'P22',
    year: 1975,
    color: true,
  },
  '14in 90° colour monitor (1980s)': {
    d: 356,
    rect: true,
    len: 330,
    neck: 29,
    ang: 90,
    mag: true,
    ph: 'P22',
    year: 1985,
    color: true,
  },
  '17in flat-square monitor (1990s)': {
    d: 432,
    rect: true,
    len: 400,
    neck: 29,
    ang: 90,
    mag: true,
    ph: 'P22',
    year: 1995,
    color: true,
  },
  '8x10 cm scope CRT (1960s)': { d: 128, rect: true, len: 380, neck: 40, ang: 24, mag: false, ph: 'P31', year: 1965 },
  'Viewfinder 1.5in (1980s)': { d: 38, rect: true, len: 90, neck: 12.5, ang: 50, mag: true, ph: 'P4', year: 1985 },
};
export const PHOS: Record<string, string> = {
  P1: '#5dff6e',
  P2: '#7dffb0',
  P4: '#e6eeff',
  P7: '#8fb8ff',
  P11: '#5aa0ff',
  P22: '#f2ecff',
  P31: '#79ff6a',
  P39: '#9cff6a',
  P45: '#ffffff',
};
/** A cathode ray tube's sizes and deflection, from the CRT list or worked out from its type number (guess is then true). */

export function crtSpec(v: string): CrtSpec {
  const n = norm(v);
  for (const [k, s] of Object.entries(CRT)) if (norm(k) === n) return s;
  const match = v.match(/^(\d+)[A-Z]{1,3}P(\d+)/i),
    inch = match ? +match[1] : 5,
    ph = match ? 'P' + match[2] : 'P1',
    mag = inch >= 7 || !/^P(1|2|11|31)$/.test(ph);
  return {
    d: inch * 25.4,
    rect: inch >= 14 && ph !== 'P7',
    len: mag ? inch * 25.4 * 1.15 + 100 : inch * 25.4 * 3.3,
    neck: mag ? 36 : inch >= 5 ? 50 : 38,
    ang: mag ? (inch >= 17 ? 90 : 70) : 22,
    mag,
    ph,
    year: 1955,
    color: ph === 'P22',
    guess: true,
  };
}
/** What a CRT's pin is called, for its type. */

export const crtPinName = (v: string, k: string) => {
  const s = crtSpec(v);
  return (
    (
      {
        k: 'cathode',
        g1: 'control grid',
        a2: s.mag ? 'final anode (HV button)' : 'final anode',
        d1: s.mag ? 'yoke H start' : 'X1 plate',
        d2: s.mag ? 'yoke H end' : 'X2 plate',
        d3: s.mag ? 'yoke V start' : 'Y1 plate',
        d4: s.mag ? 'yoke V end' : 'Y2 plate',
      } as Record<string, string>
    )[k] ?? k
  );
};
/** A skin through rings of points, capped at both ends. */
export function loft(mesh: M, rings: V3[][]) {
  const b = mesh.v.length / 3,
    n = rings[0].length;
  for (const r of rings) for (const q of r) mesh.v.push(q[0], q[1], q[2]);
  for (let i = 0; i < rings.length - 1; i++)
    for (let j = 0; j < n; j++) {
      const a = b + i * n + j,
        c = b + i * n + ((j + 1) % n),
        d = a + n,
        e = c + n;
      mesh.t.push(a, c, e, a, e, d);
    }
  const cap = (i: number, end: boolean) => {
    const r = rings[i],
      ci = mesh.v.length / 3;
    mesh.v.push(
      r.reduce((s, q) => s + q[0], 0) / n,
      r.reduce((s, q) => s + q[1], 0) / n,
      r.reduce((s, q) => s + q[2], 0) / n,
    );
    for (let j = 0; j < n; j++) {
      const a = b + i * n + j,
        c = b + i * n + ((j + 1) % n);
      if (end) mesh.t.push(ci, a, c);
      else mesh.t.push(ci, c, a);
    }
  };
  cap(0, false);
  cap(rings.length - 1, true);
}
export const ring = (x: number, a: number, b: number, e: number, zc: number, n = 96): V3[] =>
  Array.from({ length: n }, (_, j) => {
    const t = (j / n) * 2 * Math.PI,
      c = Math.cos(t),
      s = Math.sin(t),
      p = 2 / e;
    return [x, a * Math.sign(c) * Math.abs(c) ** p, zc + b * Math.sign(s) * Math.abs(s) ** p] as V3;
  });
export function crtGeo(
  part: CPart,
  piece: (name: string, color: string, x?: Partial<Piece>) => Piece,
  pins: Record<string, V3>,
) {
  const s = crtSpec(part.value),
    Rn = s.neck / 2,
    a = s.rect ? s.d * 0.4 : s.d / 2,
    b = s.rect ? s.d * 0.3 : s.d / 2,
    rF = s.rect ? Math.hypot(a, b) : a,
    fd = rF * (s.year < 1955 ? 0.16 : 0.08),
    half = ((s.ang / 2) * Math.PI) / 180;
  const Lf = Math.min(s.len * 0.75, s.mag ? ((rF - Rn) / Math.tan(half)) * 0.95 : s.len * 0.38),
    Ln = Math.max(50, s.len - Lf - fd),
    zc = b + 8,
    E = s.rect ? 5 : 2;
  const shape = (x: number) => {
    if (x <= Ln) return [Rn, Rn, 2];
    const u = Math.min(1, (x - Ln) / Lf),
      e = u ** 1.4;
    return [Rn + (a - Rn) * e, Rn + (b - Rn) * e, 2 + (E - 2) * e];
  };
  const neckRings: V3[][] = [ring(0, Rn * 0.92, Rn * 0.92, 2, zc), ring(3, Rn, Rn, 2, zc), ring(Ln, Rn, Rn, 2, zc)];
  loft(piece('neck', s.metal ? '#8e9399' : '#cfe3ea', s.metal ? { shine: true } : { see: 0.6 }).m, neckRings);
  const fun: V3[][] = [];
  for (let i = 0; i <= 32; i++) {
    const x = Ln + (Lf * i) / 32,
      [aa, bb, ee] = shape(x);
    fun.push(ring(x, aa, bb, ee, zc));
  }
  loft(
    piece(s.metal ? 'metal cone' : 'funnel (aquadag)', s.metal ? '#8e9399' : '#1d1f22', s.metal ? { shine: true } : {})
      .m,
    fun,
  );
  const xf = Ln + Lf,
    face: V3[][] = [
      ring(xf, a, b, E, zc),
      ring(xf + fd * 0.45, a * 0.97, b * 0.97, E, zc),
      ring(xf + fd * 0.85, a * 0.85, b * 0.85, E, zc),
      ring(xf + fd, a * 0.55, b * 0.55, E, zc),
    ];
  loft(piece('face glass', '#3a4248', { see: 0.5 }).m, face);
  loft(piece('phosphor', PHOS[s.ph] ?? '#5dff6e').m, [
    ring(xf + fd * 0.2, a * 0.93, b * 0.93, E, zc),
    ring(xf + fd * 0.22, a * 0.93, b * 0.93, E, zc),
  ]);
  axial(
    piece('gun', '#9aa0a6', { shine: true }).m,
    [
      [0, 8],
      [Rn * 0.42, 8],
      [Rn * 0.42, Ln * 0.5],
      [0, Ln * 0.5],
    ],
    0,
    zc,
    20,
  );
  if (!s.mag) {
    for (const sg of [-1, 1]) {
      box(
        piece('deflection plates', '#b9bdc3', { shine: true }).m,
        Ln * 0.58,
        -Rn * 0.35,
        zc + sg * Rn * 0.38 - 0.3,
        Ln * 0.7,
        Rn * 0.35,
        zc + sg * Rn * 0.38 + 0.3,
      );
      box(
        piece('deflection plates', '#b9bdc3').m,
        Ln * 0.74,
        sg * Rn * 0.38 - 0.3,
        zc - Rn * 0.35,
        Ln * 0.86,
        sg * Rn * 0.38 + 0.3,
        zc + Rn * 0.35,
      );
    }
  }
  axial(
    piece('base', '#3a2a1e').m,
    [
      [0, -14],
      [Rn * 1.02, -14],
      [Rn * 1.02, 2],
      [0, 2],
    ],
    0,
    zc,
    32,
  );
  const baseKeys = s.mag ? ['k', 'g1'] : ['k', 'g1', 'a2', 'd1', 'd2', 'd3', 'd4'];
  baseKeys.forEach((kk, i) => {
    const t = ((90 + (360 * i) / baseKeys.length) * Math.PI) / 180,
      y = Math.cos(t) * Rn * 0.7,
      z = zc + Math.sin(t) * Rn * 0.7;
    wire(
      piece('base pins', TIN, { shine: true }).m,
      [
        [-14, y, z],
        [-21, y, z],
      ],
      0.6,
      6,
    );
    pins[kk] = [-21, y, z];
  });
  if (s.mag) {
    const xb = Ln + Lf * 0.55,
      bb = shape(xb)[1];
    cyl(piece('anode button', '#c9ccd1', { shine: true }).m, xb, 0, zc + bb - 1, zc + bb + 3, 3.2, 16);
    pins.a2 = [xb, 0, zc + bb + 3];
    const yl = Math.max(35, Math.min(90, Rn * 2.2 + (90 - s.ang) * 0.6)),
      ys = Ln - yl * 0.35,
      ye = Ln + yl * 0.65,
      rin = (x: number) => shape(x)[0] + 1,
      th = 12 + rF * 0.02,
      old = s.year < 1956;
    addPlaced(piece('yoke shell', old ? '#8a6a44' : '#2a2a2a').m, 0, 0, 0, mesh => {
      const t = newMesh();
      revolve(
        t,
        [
          [rin(ys), ys],
          [rin(ys) + th, ys],
          [rin(ye) + th, ye],
          [rin(ye), ye],
        ],
        40,
      );
      for (let i = 0; i < t.v.length; i += 3) mesh.v.push(t.v[i + 2], t.v[i], t.v[i + 1] + zc);
      mesh.t.push(...t.t);
    });
    addPlaced(piece('yoke windings', '#b06a2e', { shine: true }).m, 0, 0, 0, mesh => {
      const t = newMesh();
      revolve(
        t,
        [
          [rin(ye), ye],
          [rin(ye) + th * 0.8, ye],
          [rin(ye + 6) + th * 0.5, ye + 6],
          [rin(ye + 6), ye + 6],
        ],
        40,
      );
      for (let i = 0; i < t.v.length; i += 3) mesh.v.push(t.v[i + 2], t.v[i], t.v[i + 1] + zc);
      mesh.t.push(...t.t);
    });
    if (!old)
      addPlaced(piece('yoke ferrite', '#3b3b3d').m, 0, 0, 0, mesh => {
        const x0 = ys + yl * 0.3,
          x1 = ys + yl * 0.6,
          t = newMesh();
        revolve(
          t,
          [
            [rin(x0) + th, x0],
            [rin(x0) + th + 3, x0],
            [rin(x1) + th + 3, x1],
            [rin(x1) + th, x1],
          ],
          40,
        );
        for (let i = 0; i < t.v.length; i += 3) mesh.v.push(t.v[i + 2], t.v[i], t.v[i + 1] + zc);
        mesh.t.push(...t.t);
      });
    ['d1', 'd2', 'd3', 'd4'].forEach((kk, i) => {
      const t = ((45 + 90 * i) * Math.PI) / 180,
        r = rin(ys) + th * 0.6,
        y = Math.cos(t) * r,
        z = zc + Math.sin(t) * r;
      wire(
        piece('yoke lugs', TIN, { shine: true }).m,
        [
          [ys + 1, y, z],
          [ys - 5, y, z],
        ],
        0.6,
        6,
      );
      pins[kk] = [ys - 5, y, z];
    });
    const ann = (
      name: string,
      color: string,
      x0: number,
      x1: number,
      r0: number,
      r1: number,
      extra: Partial<Piece> = {},
    ) =>
      axial(
        piece(name, color, extra).m,
        [
          [r0, x0],
          [r1, x0],
          [r1, x1],
          [r0, x1],
        ],
        0,
        zc,
        32,
      );
    if (s.ion) {
      ann('ion trap magnet', '#7a7f86', 24, 34, Rn + 0.5, Rn + 4, { shine: true });
      box(piece('ion trap magnet', '#7a7f86').m, 25, -5, zc + Rn + 4, 33, 5, zc + Rn + 11);
    }
    if (s.focus) ann('focus coil', '#4a3a28', ys - 42, ys - 10, Rn + 1, Rn + 30);
    if (s.color) {
      ann('purity rings', '#a0a4a8', ys - 20, ys - 15, Rn + 0.5, Rn + 7, { shine: true });
      for (let i = 0; i < 3; i++) {
        const t = ((90 + 120 * i) * Math.PI) / 180,
          y = Math.cos(t) * (Rn + 6),
          z = zc + Math.sin(t) * (Rn + 6);
        box(piece('convergence magnets', '#4a4a4a').m, ys - 48, y - 5, z - 5, ys - 32, y + 5, z + 5);
      }
    }
  }
  box(piece('cradle', '#8a6a44').m, xf - 22, -a * 0.55, 0, xf - 8, a * 0.55, zc - b * 0.82);
  box(cradlePiece(piece).m, Ln * 0.45 - 6, -Rn, 0, Ln * 0.45 + 6, Rn, zc - Rn);
  const sh = -s.len / 2;
  for (const name of [
    'neck',
    'metal cone',
    'funnel (aquadag)',
    'face glass',
    'phosphor',
    'gun',
    'deflection plates',
    'base',
    'base pins',
    'anode button',
    'yoke shell',
    'yoke windings',
    'yoke ferrite',
    'yoke lugs',
    'ion trap magnet',
    'focus coil',
    'purity rings',
    'convergence magnets',
    'cradle',
  ]) {
    const q = piece(name, '#000');
    for (let i = 0; i < q.m.v.length; i += 3) q.m.v[i] += sh;
  }
  for (const kk of Object.keys(pins)) pins[kk] = [pins[kk][0] + sh, pins[kk][1], pins[kk][2]];
}
