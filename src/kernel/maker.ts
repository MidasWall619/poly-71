// The maker toolbox, as exact solids: screw holes, insert holes, standoffs, hinges, snaps, pockets, knobs, joints, hulls.
// Sizes come from the metric table, and everything that has to move or slot together has its printing gap built in.
import * as replicad from 'replicad';
import { metric, rowOf, withThread } from './threads';
type S = any;
type P2 = [number, number];
const spin = (p: P2[]): S => {
  let q = replicad.draw(p[0]);
  for (const x of p.slice(1)) q = q.lineTo(x);
  return (q.close().sketchOnPlane('XZ') as any).revolve();
};
const slab = (p: P2[], h: number, plane: 'XY' | 'XZ' = 'XY'): S => {
  let q = replicad.draw(p[0]);
  for (const x of p.slice(1)) q = q.lineTo(x);
  return (q.close().sketchOnPlane(plane) as any).extrude(h);
};
const need = (v: any, what: string) => {
  if (!(+v > 0)) throw new Error(`${what} must be more than zero.`);
  return +v;
};
const cyl = (
  r: number,
  h: number,
  at: [number, number, number] = [0, 0, 0],
  d: [number, number, number] = [0, 0, 1],
): S => replicad.makeCylinder(r, h, at, d);
const hexa = (flats: number, h: number): S =>
  (replicad.drawPolysides(flats / Math.sqrt(3), 6).sketchOnPlane('XY') as any).extrude(h);
/** Ball bearing sizes by code: outer diameter, bore and width (mm). */
export const BEARINGS: Record<string, [number, number, number]> = {
  '608': [22, 7, 8],
  '625': [16, 5, 5],
  '623': [10, 4, 3],
  '6001': [28, 8, 12],
  '6201': [32, 10, 12],
};
/** Shape types the maker toolbox builds. */
export const MAKER = [
  'bolt',
  'nut',
  'tap',
  'rod',
  'screwhole',
  'insert',
  'standoff',
  'hinge',
  'snap',
  'bearing',
  'knob',
  'dovetail',
  'hull',
];
/** Builds a maker-toolbox shape as an exact solid from its parameters. */
export function maker(type: string, p: any): S {
  p = withThread(p);
  const h = +p.h,
    d = +p.m,
    g = +p.gap || 0;
  switch (type) {
    // stand-ins for threads in STEP files and drawings: the plain cylinder an engineer would draw
    case 'rod':
      return cyl(need(d, 'Size') / 2 - g, h);
    case 'tap':
      return cyl(need(d, 'Size') / 2 + g, h);
    case 'nut': {
      const T = (need(d, 'Size'), rowOf(p)),
        f = +p.flats || T[1];
      if ((p.style === 'ring' || p.style === 'plate') && !(+p.flats > 0))
        throw new Error(p.style === 'ring' ? 'Set how wide the ring is.' : 'Set how wide the plate is.');
      const body =
        p.style === 'hex'
          ? hexa(f, h)
          : p.style === 'ring'
            ? cyl(f / 2, h)
            : p.style === 'plate'
              ? (replicad.makeBox([-f / 2, -f / 2, 0], [f / 2, f / 2, h]) as S)
              : cyl(f * 0.62, h);
      return body.cut(cyl(d / 2 + g, h + 2, [0, 0, -1]));
    }
    case 'bolt': {
      const T = (need(d, 'Size'), rowOf(p)),
        s = cyl(d / 2 - g, h);
      if (p.head === 'none') return s;
      if (p.head === 'flat' && !(T[6] > 0)) throw new Error('Flat heads come in metric sizes only here.');
      if (p.head === 'flat')
        return s.fuse(
          spin([
            [0, h],
            [T[6] / 2 - 0.2, h],
            [d / 2 - g, h - (T[6] / 2 - 0.2 - d / 2 + g)],
            [0, h - (T[6] / 2 - 0.2 - d / 2 + g)],
          ]),
        );
      return s.fuse(
        (p.head === 'hex'
          ? hexa(T[1], d * 0.65)
          : cyl(p.head === 'thumb' ? Math.max(T[3] * 0.95, 6) : T[3] / 2, p.head === 'thumb' ? Math.max(d * 0.9, 4) : d)
        ).translate([0, 0, h]),
      );
    }
    case 'screwhole': {
      const T = (need(d, 'Size'), rowOf(p)),
        r = T[5] / 2 + g,
        e = 0.01;
      need(h, 'Depth');
      if (p.style === 'flat') {
        if (!(T[6] > 0)) throw new Error('Countersinks come in metric sizes only here.');
        const R0 = T[6] / 2 + g,
          k = Math.min(R0 - r, h * 0.8);
        return spin([
          [0, 0],
          [r, 0],
          [r, h - k],
          [R0, h],
          [R0, h + e],
          [0, h + e],
        ]);
      }
      if (p.style === 'socket') {
        const R0 = T[3] / 2 + 0.35 + g,
          k = Math.min(d + 0.4, h * 0.85);
        return spin([
          [0, 0],
          [r, 0],
          [r, h - k],
          [R0, h - k],
          [R0, h + e],
          [0, h + e],
        ]);
      }
      return cyl(r, h + e);
    }
    case 'insert': {
      const T = (need(d, 'Size'), rowOf(p)),
        r = T[7] / 2 + g,
        k = h > 0 ? h : T[8],
        c = Math.min(0.6, k / 4);
      return spin([
        [0, 0],
        [r, 0],
        [r, k - c],
        [r + c, k],
        [r + c, k + 0.01],
        [0, k + 0.01],
      ]);
    }
    case 'standoff': {
      const T = (need(d, 'Size'), rowOf(p)),
        hole = p.style === 'insert' ? T[7] / 2 : p.style === 'through' ? T[5] / 2 : d * 0.425,
        r = Math.max(need(p.w, 'Width') / 2, hole + 0.8),
        f = Math.min(+p.flare || 0, h * 0.6),
        b = p.style === 'through' ? -1 : Math.max(0, Math.min(1.2, h * 0.2)),
        s = spin(
          f > 0.05
            ? [
                [0, 0],
                [r + f, 0],
                [r, f],
                [r, h],
                [0, h],
              ]
            : [
                [0, 0],
                [r, 0],
                [r, h],
                [0, h],
              ],
        );
      return s.cut(cyl(hole, h + 4, [0, 0, b]));
    }
    case 'hinge':
      return hinge(p);
    case 'snap': {
      const L = need(p.h, 'Length'),
        t = need(p.t, 'Thickness'),
        w = need(p.w, 'Width'),
        k = need(p.hook, 'Hook'),
        up = Math.min(k * 2.4, L * 0.4),
        f = Math.min(t, L * 0.15);
      return slab(
        [
          [0, 0],
          [t + f, 0],
          [t, f],
          [t, L - up],
          [t + k, L - up],
          [t + k, L - up * 0.8],
          [t * 0.55, L],
          [0, L],
        ],
        w,
        'XZ',
      ).translate([-t / 2, w / 2, 0]);
    }
    case 'bearing': {
      const b = BEARINGS[p.size] || BEARINGS['608'],
        r = b[0] / 2 + g,
        under = need(p.h, 'Depth');
      if (under < b[1])
        throw new Error(`This bearing is ${b[1]} mm thick, so the pocket has to be at least that deep.`);
      return spin([
        [0, 0],
        [b[0] / 2 - 2, 0],
        [b[0] / 2 - 2, under - b[1]],
        [r, under - b[1]],
        [r, under + 0.01],
        [0, under + 0.01],
      ]);
    }
    case 'knob': {
      const r = need(p.w, 'Width') / 2,
        n = Math.max(0, Math.round(p.ribs)),
        sh = +p.shaft / 2 + g;
      let q: any = replicad.drawCircle(r);
      if (n > 2) {
        const c = Math.min(r * 0.3, ((Math.PI * r) / n) * 0.62);
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          q = q.cut(replicad.drawCircle(c).translate((r + c * 0.55) * Math.cos(a), (r + c * 0.55) * Math.sin(a)));
        }
      }
      let s = (q.sketchOnPlane('XY') as any).extrude(need(h, 'Height')) as S;
      const cap = Math.min(1.2, h * 0.12);
      s = s.intersect(
        spin([
          [0, 0],
          [r + 1, 0],
          [r + 1, h - cap - 1],
          [r - cap, h],
          [0, h],
        ]),
      );
      if (sh > 0.2) {
        if (sh > r * 0.8) throw new Error('The shaft is too big for this knob.');
        let c: any = replicad.drawCircle(sh);
        const fl = +p.flat;
        if (fl > 0.05 && fl < sh) c = c.cut(replicad.drawRectangle(sh * 2, sh * 2).translate(0, sh * 2 - fl));
        s = s.cut((c.sketchOnPlane('XY') as any).extrude(h * 0.72 + 1).translate([0, 0, -1]));
      }
      const mark = Math.min(1.4, r * 0.16);
      return s.cut(replicad.makeBaseBox(mark, r * 0.62, 1.6).translate([0, r * 0.62, h - 0.8]));
    }
    case 'dovetail': {
      const w = need(p.w, 'Neck width') / 2 + g,
        D = need(p.d, 'Depth') + g,
        o = D * Math.tan(((+p.angle || 14) * Math.PI) / 180);
      return slab(
        [
          [-w, 0],
          [w, 0],
          [w + o, D],
          [-w - o, D],
        ],
        need(h, 'Height'),
      );
    }
    case 'hull':
      return hull(need(p.w, 'Length'), need(p.d, 'Beam'), need(h, 'Depth'), Math.max(0.05, Math.min(1, +p.bow)));
  }
  throw new Error('Unknown maker bit.');
}
/** Prints in one go, already assembled: cones on one leaf sit in sockets in the other, so no pin is needed. */
function hinge(p: any): S {
  const L = need(p.w, 'Length'),
    leaf = need(p.d, 'Leaf width'),
    t = need(p.t, 'Thickness'),
    n = Math.max(3, Math.round(p.knuckles) | 1),
    g = Math.max(0.1, +p.gap),
    Rk = Math.max(t + 0.3, 2.6),
    k = (L - g * (n - 1)) / n;
  if (k < Rk * 1.5) throw new Error('Too many knuckles for this length. Use fewer, or a longer hinge.');
  if (leaf < Rk * 2.5) throw new Error('The leaves need to be wider.');
  const x0 = (i: number) => -L / 2 + i * (k + g),
    rb = Rk * 0.62,
    hc = Math.min(rb, k * 0.42);
  let sides: S[] = [1, -1].map(s => {
    let b = replicad.makeBox([-L / 2, 0, 0], [L / 2, s * leaf, t]) as S;
    for (let i = 0; i < n; i++)
      if ((i % 2 === 0) !== s > 0)
        b = b.cut(
          replicad.makeBox(
            [i === 0 ? -L : x0(i) - g, -s * 1, -1],
            [i === n - 1 ? L : x0(i) + k + g, s * (Rk + g), t + 1],
          ),
        );
    return b;
  });
  const cone = (x: number, dir: number, r: number, h: number): S =>
    (
      spin([
        [0, 0],
        [r, 0],
        [0, h],
      ]) as S
    )
      .rotate(90 * dir, [0, 0, 0], [0, 1, 0])
      .translate([x, 0, Rk]);
  for (let i = 0; i < n; i++) {
    const a = i % 2 === 0 ? 0 : 1;
    let q = cyl(Rk, k, [x0(i), 0, Rk], [1, 0, 0]).fuse(
      replicad.makeBox([x0(i), 0, 0], [x0(i) + k, (a ? -1 : 1) * Rk, t]),
    );
    if (a === 0) {
      if (i > 0) q = q.fuse(cone(x0(i) + 0.001, -1, rb, hc));
      if (i < n - 1) q = q.fuse(cone(x0(i) + k - 0.001, 1, rb, hc));
    }
    sides[a] = sides[a].fuse(q);
  }
  // sockets last, so the leaf can't fill them back in
  for (let i = 1; i < n; i += 2)
    sides[1] = sides[1].cut(cone(x0(i) - 0.001, 1, rb, hc)).cut(cone(x0(i) + k + 0.001, -1, rb, hc));
  const m = +p.m;
  if (m > 0) {
    const T = metric(m),
      c = leaf * 0.6,
      H = (x: number, y: number) =>
        (maker('screwhole', { m, h: t + 1, style: 'flat', gap: 0 }) as S).translate([x, y, -1]);
    if (T[6] < leaf - Rk - 2)
      sides = sides.map((b, i) => {
        for (const s of [-1, 1]) b = b.cut(H(s * L * 0.3, (i ? -1 : 1) * (Rk + (leaf - Rk) * 0.55)));
        return b;
      });
    void c;
  }
  return replicad.makeCompound(sides);
}
/** A ship's hull: sharp bow at +X, full middle, tucked stern, open deck. */
function hull(L: number, B: number, D: number, bow: number): S {
  const st = [0, 0.025, 0.055, 0.1, 0.16, 0.23, 0.3, 0.4, 0.5, 0.6, 0.68, 0.75, 0.81, 0.86, 0.905, 0.94, 0.967, 0.985],
    beam = (t: number) =>
      t < 0.3
        ? 0.42 + 0.58 * Math.sin((Math.min(1, t / 0.3) * Math.PI) / 2)
        : t < 0.62
          ? 1
          : Math.max(0.03, 1 - ((t - 0.62) / 0.38) ** (1.3 + bow * 1.2)),
    keel = (t: number) => (t < 0.16 ? (1 - t / 0.16) ** 1.6 * 0.42 : t > 0.93 ? ((t - 0.93) / 0.07) ** 2 * 0.2 : 0),
    full = (t: number) => (t < 0.2 ? 0.5 + t : t > 0.7 ? Math.max(0.5, 0.86 - (t - 0.7) * 1.2) : 0.86);
  const w = st.map(t => {
    const b = (B / 2) * beam(t),
      z0 = D * keel(t),
      x = -L / 2 + (L * t) / st[st.length - 1],
      f = full(t),
      top = D * (1 + 0.12 * Math.max(0, t - 0.55) ** 1.5 * 3),
      bilge = z0 + (top - z0) * (1 - f) * 0.9 + (top - z0) * 0.12,
      c = b * (0.55 + 0.45 * Math.min(1, f + 0.12)),
      e = b * Math.max(0.06, f - 0.22),
      m = Math.SQRT1_2,
      M0 = (s: number): [number, number, number] => [x, s * (e + (c - e) * m), bilge - (bilge - z0) * m];
    return replicad.assembleWire([
      replicad.makeLine([x, -b, top], [x, b, top]),
      replicad.makeLine([x, b, top], [x, c, bilge]),
      replicad.makeThreePointArc([x, c, bilge], M0(1), [x, e, z0]),
      replicad.makeLine([x, e, z0], [x, -e, z0]),
      replicad.makeThreePointArc([x, -e, z0], M0(-1), [x, -c, bilge]),
      replicad.makeLine([x, -c, bilge], [x, -b, top]),
    ]);
  });
  const s = replicad.loft(w, { ruled: false }) as S,
    low = s.boundingBox.bounds[0][2];
  return Math.abs(low) > 1e-4 ? s.translate([0, 0, -low]) : s;
}
