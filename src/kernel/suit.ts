// Fursuit parts of our own. Each one is worked out from a few numbers (a head measurement, a fan size, a shoe length),
// so there is nothing to credit and everything can be resized. All are watertight bodies made with Manifold.
import type { Node } from '../shared/types';
import { bodyPiece, bodyProblem } from '../shared/pattern/bodyform';
/** Fursuit part types the kernel builds. */
export const SUIT = [
  'headbase',
  'eyeblank',
  'jawset',
  'jawhinge',
  'suitnose',
  'sewclaw',
  'suithorn',
  'fanmount',
  'footsole',
  'tailclip',
  'bodyform',
];
/** True for fursuit parts. */
export const isSuit = (node: Node) => SUIT.includes(node.type);
type P3 = [number, number, number];
const need = (v: any, what: string, lo = 0) => {
  if (!(+v > lo)) throw new Error(`${what} must be more than ${lo || 'zero'}.`);
  return +v;
};
const smin = (a: number, b: number, k: number) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - (h * h * k) / 4;
};
const egg = (x: number, y: number, z: number, a: number, b: number, c: number) => {
  const k0 = Math.hypot(x / a, y / b, z / c),
    k1 = Math.hypot(x / (a * a), y / (b * b), z / (c * c));
  return k1 < 1e-9 ? -Math.min(a, b, c) : (k0 * (k0 - 1)) / k1;
};
const ball = (x: number, y: number, z: number, r: number) => Math.hypot(x, y, z) - r;
/** A fat line from one point to another, thinner at one end, and as wide as you like. */
const limb = (x: number, y: number, z: number, a: P3, b: P3, r0: number, r1: number, wide = 1) => {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
    p = [x - a[0], y - a[1], z - a[2]],
    t = Math.max(0, Math.min(1, (p[0] * d[0] + p[1] * d[1] + p[2] * d[2]) / (d[0] * d[0] + d[1] * d[1] + d[2] * d[2])));
  return Math.hypot((p[0] - d[0] * t) / wide, p[1] - d[1] * t, p[2] - d[2] * t) - (r0 + (r1 - r0) * t);
};

// snout length, snout size at the face and at the nose, snout width, cheeks, brow, and how the eyes tilt
const FACE: Record<string, [number, number, number, number, number, number, number]> = {
  cat: [16, 40, 32, 1.32, 54, 24, 14],
  dog: [66, 46, 33, 1.2, 42, 27, 4],
  fox: [66, 42, 20, 1.1, 56, 24, 18],
  bear: [38, 50, 41, 1.2, 50, 26, 0],
  deer: [72, 42, 29, 1, 30, 24, -6],
  dragon: [96, 46, 35, 1.15, 34, 37, 20],
};
function headbase(M: any, p: any): any {
  const s = need(p.around, 'Head size', 299) / 580,
    t = need(p.wall, 'Wall', 0.7),
    f = FACE[p.kind] || FACE.cat,
    pad = 14 + t,
    X = 80.5 * s + pad,
    Y = 103.5 * s + pad,
    Z = 105 * s + pad,
    zc = 128 * s,
    L = f[0] * s * need(p.snout, 'Snout length'),
    mz = 70 * s,
    K = 30 * s,
    e = Math.max(1.2, +p.fine || 3),
    tip: P3 = [0, -Y - L, mz - 3 * s],
    root: P3 = [0, -Y * 0.6, mz + 9 * s];
  const face = (x: number, y: number, z: number) => {
    const a = Math.abs(x);
    let d = egg(x, y, Math.max(0, z - zc), X, Y, Z);
    d = smin(d, ball(a - 46 * s, y + Y * 0.66, z - 80 * s, f[4] * s), K);
    d = smin(d, ball(a - 33 * s, y + Y * 0.78, z - 158 * s, f[5] * s), K);
    return smin(d, limb(x, y, z, root, tip, f[1] * s, f[2] * s, f[3]), K * 1.15);
  };
  const box = { min: [-X - 40 * s, tip[1] - f[2] * s - 12, -8], max: [X + 40 * s, Y + 10, zc + Z + 10] };
  let b = M.Manifold.levelSet((v: P3) => -face(v[0], v[1], v[2]), box, e, 0, e * 0.01)
    .simplify(0.05)
    .subtract(M.Manifold.levelSet((v: P3) => -face(v[0], v[1], v[2]) - t, box, e * 1.3, 0, e * 0.02).simplify(0.08));
  b = b.trimByPlane([0, 0, 1], 0);
  if (p.cover === 'face') b = b.trimByPlane([0, -1, 0], -12 * s);
  const cut: any[] = [],
    E = +p.eyes * s;
  if (E > 0)
    for (const i of [-1, 1])
      cut.push(
        M.Manifold.cylinder(Y + L + 60, E * 0.5, E * 0.56, 64)
          .scale([1, 1.16, 1])
          .rotate([0, 0, i * f[6]])
          .rotate([90, 0, 0])
          .rotate([0, 0, i * 14])
          .translate([i * 36 * s, -Y * 0.36, 138 * s]),
      );
  const g = +p.mouth * s;
  if (g > 0) {
    const far = tip[1] - f[2] * s - 30,
      w = 2 * f[1] * s * f[3] + 90,
      rod = (y: number, z: number, r: number) =>
        M.Manifold.cylinder(w, r, r, 24)
          .rotate([0, 90, 0])
          .translate([-w / 2, y, z]),
      y0 = Math.min(-Y * 0.9, tip[1] + f[2] * s + 12 * s);
    cut.push(
      M.Manifold.hull([
        rod(y0, mz - 16 * s, 2),
        rod(far, mz - 16 * s + g * 0.55, 2),
        rod(far, mz - 16 * s - g * 0.75, 2),
      ]),
    );
  }
  if (p.vents !== 'none')
    for (const [el, n] of [
      [28, 13],
      [50, 10],
      [70, 6],
    ])
      for (let i = 0; i < n; i++) {
        const az = -90 + 62 + ((i + 0.5) * (360 - 124)) / n;
        if (el < 40 && Math.abs(((az + 90 + 540) % 360) - 180) < 66) continue;
        cut.push(
          M.Manifold.cylinder(Math.max(X, Y, Z), 6.5 * s, 6.5 * s, 20)
            .translate([0, 0, 40 * s])
            .rotate([0, 90 - el, az])
            .translate([0, 0, zc]),
        );
      }
  if (cut.length) b = b.subtract(M.Manifold.union(cut));
  const l = b.decompose().sort((a: any, c: any) => c.volume() - a.volume());
  return l.length > 1 ? M.Manifold.union(l.filter((q: any) => q.volume() > l[0].volume() * 0.02)) : b;
}

const ring = (n: number, f: (a: number) => [number, number]) =>
  Array.from({ length: n }, (_, i) => f((i / n) * Math.PI * 2));
/** The eye's outline, seen from the front, for the right-hand side of the face. */
function outline(M: any, kind: string, w: number, h: number): any {
  const C = M.CrossSection,
    r = Math.min(w, h) * 0.09,
    oval = (a: number, b: number) => new C(ring(72, t => [a * Math.cos(t), b * Math.sin(t)]));
  let o: any;
  if (kind === 'almond')
    o = new C(
      ring(72, t => {
        const x = Math.cos(t),
          y = Math.sin(t);
        return [x * (w / 2 - r), Math.sign(y) * Math.pow(Math.abs(y), 1.5) * (h / 2 - r) + x * h * 0.12];
      }),
    ).offset(r, 'Round');
  else if (kind === 'toony' || kind === 'sleepy') {
    const lid = kind === 'toony' ? 0.24 : -0.02,
      sl = kind === 'toony' ? 0.34 : 0.06;
    o = oval(w / 2, h / 2)
      .intersect(
        new C([
          [-w, -h],
          [w, -h],
          [w, h * (lid + sl)],
          [-w, h * (lid - sl)],
        ]),
      )
      .offset(-r, 'Round')
      .offset(r, 'Round');
  } else o = oval(w / 2, h / 2);
  return o;
}
function eyeblank(M: any, p: any): any {
  const w = need(p.w, 'Width'),
    h = need(p.h, 'Height'),
    d = need(p.depth, 'Depth', 2),
    t = need(p.wall, 'Wall', 0.3),
    f = Math.max(0, +p.flange),
    o = outline(M, p.kind, w, h),
    k = Math.max(0.3, 1 - ((d * 0.55) / Math.min(w, h)) * 2 * 0.5),
    K: [number, number] = [k, k];
  let b = M.Manifold.extrude(o.offset(t, 'Round'), d, 0, 0, K);
  if (f > 0) b = b.add(M.Manifold.extrude(o.offset(t + f, 'Round'), 1.6));
  const inner = d - t,
    ki = 1 - ((1 - k) * inner) / d;
  b = b
    .subtract(M.Manifold.extrude(o, inner + 0.001, 0, 0, [ki, ki]).translate([0, 0, 0]))
    .subtract(M.Manifold.extrude(o, 0.4, 0, 0, [1, 1]).translate([0, 0, -0.2]));
  const q = Math.max(0.1, Math.min(0.95, +p.pupil)),
    win = new M.CrossSection(
      ring(60, a => [
        w * k * 0.5 * q * (p.slit === 'slit' ? 0.42 : 0.8) * Math.cos(a),
        h * k * 0.5 * Math.min(0.96, q * 1.25) * Math.sin(a),
      ]),
    ).intersect(o.scale([k * 0.9, k * 0.9]));
  b = b.subtract(M.Manifold.extrude(win, t * 3).translate([0, 0, d - t * 2]));
  return p.side === 'left' ? b.mirror([1, 0, 0]) : b;
}
/** Balls along a path, joined up. Good for claws, horns and gums. */
const chain = (M: any, l: [number, number, number, number][], n = 28) => {
  const b = l.map(([x, y, z, r]) => M.Manifold.sphere(r, n).translate([x, y, z]));
  return M.Manifold.union(b.slice(1).map((q: any, i: number) => M.Manifold.hull([b[i], q])));
};
function jawset(M: any, p: any): any {
  const w = need(p.w, 'Width'),
    d = need(p.d, 'Depth'),
    F = need(p.fang, 'Fang length'),
    g = need(p.gum, 'Gum height', 1),
    up = p.row !== 'lower',
    n = Math.max(3, Math.round(+p.teeth)),
    at = (a: number) => [(w / 2) * Math.sin(a), -d * Math.cos(a) + d / 2] as const,
    r = g * 0.55;
  let len = 0;
  const path: [number, number, number][] = [];
  for (let i = 0; i <= 120; i++) {
    const a = ((i / 120) * Math.PI) / 2,
      q = at(a);
    if (i) {
      const o = path[i - 1];
      len += Math.hypot(q[0] - at(o[0])[0], q[1] - at(o[0])[1]);
    }
    path.push([a, len, 0]);
  }
  const where = (s: number) => path.find(q => q[1] >= s)?.[0] ?? Math.PI / 2,
    pitch = len / (n + 0.6),
    parts: any[] = [
      chain(
        M,
        Array.from({ length: 33 }, (_, i) => {
          const q = at(-Math.PI / 2 + (i / 32) * Math.PI);
          return [q[0], q[1], g * 0.5, r] as [number, number, number, number];
        }),
        20,
      ),
    ];
  for (let i = 0; i < n; i++)
    for (const m of [-1, 1]) {
      const c = i === (up ? 2 : 1) + (n > 5 ? 1 : 0) - 1,
        h = c ? F * (up ? 1 : 0.85) : i < 2 ? F * 0.34 : F * (0.5 - 0.03 * i),
        a = m * where((i + 0.55) * pitch),
        q = at(a),
        R = Math.min(r * 0.95, pitch * (c ? 0.62 : 0.47)),
        lean = c ? 0.16 : 0.04;
      parts.push(
        M.Manifold.hull([
          M.Manifold.sphere(R, 20)
            .scale([1, 1, 0.6])
            .translate([q[0], q[1], g * 0.9]),
          M.Manifold.sphere(R * 0.72, 18).translate([q[0], q[1] - h * lean * 0.4, g + h * 0.5]),
          M.Manifold.sphere(Math.max(0.45, R * (c ? 0.2 : 0.34)), 14).translate([q[0], q[1] + h * lean * 0.4, g + h]),
        ]),
      );
    }
  return M.Manifold.union(parts)
    .trimByPlane([0, 0, 1], g * 0.12)
    .translate([0, 0, -g * 0.12]);
}
function jawhinge(M: any, p: any): any {
  const L = need(p.l, 'Arm length', 15),
    t = need(p.t, 'Thickness', 1),
    m = need(p.m, 'Bolt'),
    R = Math.max(m * 1.5, 7),
    C = M.CrossSection,
    disc = (r: number, x: number, y = 0) => C.circle(r, 48).translate([x, y]),
    arm = C.hull([disc(R, 0), disc(R * 0.8, L)]),
    holes = [disc(m / 2 + 0.2, 0), ...[0.45, 0.68, 0.91].map(q => disc(1.8, L * q))];
  const A = M.Manifold.extrude(arm.add(C.hull([disc(2.6, R * 0.6, R + 3), disc(2.6, 0, R * 0.6)])), t).subtract(
      M.Manifold.extrude(C.union(holes), t * 3).translate([0, 0, -t]),
    ),
    B = M.Manifold.extrude(arm.add(C.hull([disc(2.6, -R * 0.3, -R - 3), disc(2.6, 0, -R * 0.5)])), t)
      .subtract(M.Manifold.extrude(C.union(holes), t * 3).translate([0, 0, -t]))
      .subtract(
        M.Manifold.cylinder(t * 0.62, (m * 1.8) / Math.sqrt(3) + 0.15, (m * 1.8) / Math.sqrt(3) + 0.15, 6).translate([
          0,
          0,
          t * 0.5,
        ]),
      );
  const hook = (x: number, y: number) =>
    M.Manifold.union([
      M.Manifold.cylinder(t + 5, 2.4, 2.4, 28),
      M.Manifold.cylinder(1.6, 2.4, 3.8, 28).translate([0, 0, t + 3.4]),
      M.Manifold.cylinder(1.4, 3.8, 3.8, 28).translate([0, 0, t + 5]),
    ]).translate([x, y, 0]);
  const a = A.add(hook(R * 0.6, R + 3)),
    b = B.add(hook(-R * 0.3, -R - 3)),
    gap = R + 7;
  return M.Manifold.union([
    a.translate([-L / 2, -gap, 0]),
    b.translate([-L / 2, gap, 0]),
    M.Manifold.difference([
      M.Manifold.cylinder(1.2, R, R, 48),
      M.Manifold.cylinder(4, m / 2 + 0.3, m / 2 + 0.3, 32).translate([0, 0, -1]),
    ]).translate([L / 2 + R * 2.2, 0, 0]),
  ]);
}
function suitnose(M: any, p: any): any {
  const w = need(p.w, 'Width', 5),
    k = w / 46,
    t = need(p.wall, 'Wall', 0.7),
    h = p.kind === 'cat' ? 0.78 : 1,
    dog = p.kind !== 'cat',
    D = +p.d / 26,
    up = p.kind === 'bear' ? 0.92 : 1,
    shape = (x: number, y: number, z: number) => {
      x /= k;
      y /= k * D;
      z /= k;
      const a = Math.abs(x);
      let d = egg(x, y + 4, z - 4 * h, dog ? 22 * up : 21, dog ? 19 : 13, dog ? 13 * h : 10);
      d = smin(d, egg(a - (dog ? 11 : 9), y + 7, z - (dog ? 3 : 4), 12, 13, dog ? 12 : 8.5), 7);
      return smin(d, egg(x, y + 8, z + (dog ? 6 : 7), dog ? 8 : 6, dog ? 12 : 9, 11), dog ? 9 : 8) * k * Math.min(1, D);
    };
  const e = Math.max(0.35, w / 60),
    box = { min: [-w * 0.62, -w * D * 0.72, -w * 0.55], max: [w * 0.62, w * D * 0.5, w * 0.55] };
  let b = M.Manifold.levelSet((v: P3) => -shape(v[0], v[1], v[2]), box, e).simplify(0.03);
  const inner = M.Manifold.levelSet((v: P3) => -shape(v[0], v[1], v[2]) - t, box, e),
    Q = (x: number, y: number, z: number, r: number) =>
      [x * k, y * k * D, z * k, r * k] as [number, number, number, number],
    holes = [-1, 1].map(i =>
      chain(
        M,
        dog
          ? [Q(i * 8, -27, 1, 3.2), Q(i * 10, -19, 2, 3.3), Q(i * 17, -18, -1, 2.2), Q(i * 23, -12, -3, 1.2)]
          : [Q(i * 6, -19, 1, 2), Q(i * 9, -14, 2, 2.2), Q(i * 16, -12, 2, 1.1)],
        20,
      ),
    );
  b = b.subtract(M.Manifold.union(holes)).trimByPlane([0, -1, 0], 0);
  if (w > 20) b = b.subtract(inner.trimByPlane([0, -1, 0], 0).translate([0, 0.01, 0]));
  const l = b.decompose().sort((a: any, c: any) => c.volume() - a.volume());
  return l[0].rotate([-90, 0, 0]);
}
function curl(
  w: number,
  h: number,
  deg: number,
  n: number,
  taper: (t: number) => number,
  sharp: number,
): [number, number, number, number][] {
  const a = (deg * Math.PI) / 180,
    R = a > 0.02 ? h / a : 0;
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n,
      q = a * t;
    return [0, R ? -R * (1 - Math.cos(q)) : 0, R ? R * Math.sin(q) : h * t, Math.max(sharp, (w / 2) * taper(t))];
  });
}
function sewclaw(M: any, p: any): any {
  const w = need(p.w, 'Base width', 2),
    h = need(p.h, 'Length', 4),
    f = Math.max(0, +p.flange),
    t = 1.8,
    b = chain(
      M,
      curl(w, h - t, +p.curve, 18, q => Math.pow(1 - q, 0.72), 0.5).map(q => [q[0], q[1], q[2] + t, q[3]] as any),
      32,
    ).trimByPlane([0, 0, 1], 0),
    R = w / 2 + f,
    n = Math.max(6, Math.round(R * 1.1));
  if (!(f > 0)) return b;
  return b
    .add(M.Manifold.cylinder(t, R, R, 64))
    .subtract(
      M.Manifold.union(
        Array.from({ length: n }, (_, i) =>
          M.Manifold.cylinder(t + 4, 0.9, 0.9, 16)
            .translate([R - f / 2, 0, -1])
            .rotate([0, 0, ((i + 0.5) * 360) / n]),
        ),
      ),
    )
    .subtract(M.Manifold.sphere(1, 40).scale([w * 0.3, w * 0.3, Math.min(h * 0.4, w * 0.8)]));
}
function suithorn(M: any, p: any): any {
  const w = need(p.w, 'Base width', 3),
    h = need(p.h, 'Length', 6),
    n = Math.max(0, Math.round(+p.ridges)),
    N = Math.min(90, Math.max(24, n * 5)),
    b = chain(
      M,
      curl(w, h, +p.curve, N, t => (1 - t * 0.9) * (1 + (n ? 0.085 * Math.cos(t * n * Math.PI * 2) : 0)), 0.9),
      36,
    ).trimByPlane([0, 0, 1], 0),
    t = need(p.wall, 'Wall', 0);
  if (w / 2 <= t + 2) return b;
  return b.subtract(
    chain(
      M,
      curl(w - t * 2, h * 0.8, +p.curve * 0.8, 24, q => 1 - q * 0.86, 0.8).map(
        q => [q[0], q[1], q[2] - 0.01, q[3]] as any,
      ),
      28,
    ),
  );
}
const FANS: Record<string, number> = { 25: 20, 30: 24, 40: 32, 50: 40, 60: 50, 70: 60, 80: 71.5, 92: 82.5, 120: 105 };
function fanmount(M: any, p: any): any {
  const S = +p.size,
    gap = FANS[S] ?? S * 0.83,
    t = need(p.t, 'Thickness', 0.7),
    C = M.CrossSection,
    sq = (a: number, r: number) => C.square([a - r * 2, a - r * 2], true).offset(r, 'Round'),
    o = S + 4,
    tabs = [0, 90, 180, 270].map(a =>
      C.hull([C.circle(6, 40).translate([o / 2 + 7, 0]), C.square([2, 20], true).translate([o / 2 - 1, 0])]).rotate(a),
    ),
    R = S / 2 - 1.5,
    d = S > 60 ? 4.5 : S > 40 ? 4.3 : 3.2;
  let b = M.Manifold.extrude(C.union([sq(o, 5), ...tabs]), t);
  const holes: any[] = [0, 90, 180, 270].flatMap(a => [
    C.circle(d / 2 + 0.1, 28)
      .translate([gap / 2, gap / 2])
      .rotate(a),
    C.circle(2.1, 24)
      .translate([o / 2 + 7, 0])
      .rotate(a),
  ]);
  let air = C.circle(R, 96);
  if (p.grill === 'hex') {
    const c = Math.max(6, S / 8),
      l: any[] = [],
      H = C.circle(c / 2 / Math.cos(Math.PI / 6) - 0.7, 6).rotate(30);
    for (let i = -9; i <= 9; i++)
      for (let j = -9; j <= 9; j++) {
        const x = (i + (j & 1) / 2) * c,
          y = (j * c * Math.sqrt(3)) / 2;
        if (Math.hypot(x, y) < R + c) l.push(H.translate([x, y]));
      }
    air = C.union(l).intersect(air);
  } else if (p.grill === 'rings') {
    const bars = C.union([
      C.square([S, 1.8], true),
      C.square([1.8, S], true),
      C.circle(R * 0.66 + 0.9, 72).subtract(C.circle(R * 0.66 - 0.9, 72)),
      C.circle(R * 0.33 + 0.9, 60).subtract(C.circle(R * 0.33 - 0.9, 60)),
    ]);
    air = air.subtract(bars);
  }
  b = b.subtract(M.Manifold.extrude(C.union([...holes, air]), t * 3).translate([0, 0, -t]));
  const lip = +p.lip;
  if (lip > 0) b = b.add(M.Manifold.extrude(sq(o, 5).subtract(sq(S + 0.6, 3)), lip + t));
  return b;
}
function footsole(M: any, p: any): any {
  const L = need(p.shoe, 'Shoe length', 80),
    t = need(p.t, 'Thickness', 1),
    n = Math.max(3, Math.min(5, Math.round(+p.toes))),
    e = need(p.room, 'Extra width', -1),
    W = L * 0.36 + e,
    C = M.CrossSection,
    TR = (W / n) * 0.74,
    len = L + e * 0.6,
    heel = C.circle(W * 0.43, 64).translate([0, -len / 2 + W * 0.43]),
    ball = C.circle(W * 0.52, 64).translate([0, len * 0.12]),
    toes = Array.from({ length: n }, (_, i) => {
      const q = n > 1 ? (i / (n - 1)) * 2 - 1 : 0;
      return [q * (W * 0.5 - TR * 0.62), len * 0.5 - TR * 0.55 - Math.abs(q) ** 2 * TR * 0.75] as const;
    }),
    shape = C.union([
      C.hull([heel, ball]),
      ...toes.map(([x, y]) =>
        C.hull([C.circle(TR, 40).translate([x, y]), C.circle(TR * 0.8, 32).translate([x * 0.7, len * 0.12])]),
      ),
    ])
      .offset(-3, 'Round')
      .offset(3, 'Round');
  const tr = +p.tread,
    z0 = Math.max(0, tr),
    pads = [
      C.hull([
        C.circle(W * 0.2, 40).translate([-W * 0.14, len * 0.1]),
        C.circle(W * 0.2, 40).translate([W * 0.14, len * 0.1]),
        C.circle(W * 0.17, 40).translate([0, len * 0.22]),
      ]),
      C.circle(W * 0.27, 48).translate([0, -len / 2 + W * 0.42]),
      ...toes.map(([x, y]) =>
        C.circle(TR * 0.56, 32)
          .scale([0.86, 1.15])
          .translate([x * 0.96, y - TR * 0.02]),
      ),
    ];
  let b = M.Manifold.extrude(shape, t).translate([0, 0, z0]);
  if (+p.rim > 0)
    b = b.add(M.Manifold.extrude(shape.subtract(shape.offset(-2.4, 'Round')), +p.rim).translate([0, 0, z0 + t]));
  if (tr > 0)
    b = b.add(M.Manifold.union(pads.map(q => M.Manifold.extrude(q.offset(-1, 'Round'), tr + 0.5, 0, 0, [1, 1]))));
  return b;
}
function tailclip(M: any, p: any): any {
  const w = need(p.w, 'Width', 20),
    d = need(p.d, 'Height', 20),
    t = need(p.t, 'Thickness', 1),
    B = need(p.belt, 'Belt width', 5) + 2,
    C = M.CrossSection,
    r = Math.min(w, d) * 0.2,
    sl = C.square([7, B], true).offset(1, 'Round');
  if (B > d - 14) throw new Error('The belt is too wide for this clip. Make the clip taller.');
  const plate = C.square([w - r * 2, d - r * 2], true).offset(r, 'Round'),
    ho: any[] = [sl.translate([-w * 0.27, 0]), sl.translate([w * 0.27, 0])],
    nx = Math.max(2, Math.round(w / 11)),
    ny = Math.max(1, Math.round(d / 14));
  for (let i = 0; i < nx; i++)
    for (const s of [-1, 1])
      ho.push(C.circle(1.3, 20).translate([(i / (nx - 1) - 0.5) * (w - r * 2), s * (d / 2 - 4)]));
  for (let i = 0; i < ny; i++)
    for (const s of [-1, 1])
      ho.push(C.circle(1.3, 20).translate([s * (w / 2 - 4), ((i + 0.5) / ny - 0.5) * (d - r * 2)]));
  return M.Manifold.extrude(plate.subtract(C.union(ho)), t);
}
const MAKE: Record<string, (M: any, p: any) => any> = {
  headbase,
  eyeblank,
  jawset,
  jawhinge,
  suitnose,
  sewclaw,
  suithorn,
  fanmount,
  footsole,
  tailclip,
  bodyform,
};
/** A piece of the body form (shared/pattern/bodyform.ts) as a watertight body. */
function bodyform(M: any, p: any): any {
  const problem = bodyProblem(p);
  if (problem) throw new Error(problem);
  const s = bodyPiece(p.piece, p);
  return new M.Manifold(
    new M.Mesh({ numProp: 3, vertProperties: Float32Array.from(s.pos), triVerts: Uint32Array.from(s.tri) }),
  );
}
/** Sat on the mat, centred, like every other shape. */
export function suitBody(M: any, node: Node): any {
  const b = MAKE[node.type](M, node.params);
  if (b.isEmpty()) throw new Error("That can't be made with these numbers.");
  const q = b.boundingBox();
  return b.translate([-(q.min[0] + q.max[0]) / 2, -(q.min[1] + q.max[1]) / 2, -q.min[2]]);
}
