// The maker library's mechanical parts, as exact solids: simple machines, gears and motion, shafts, fasteners,
// joints, frames, motor and board mounts, and handles. Centred on X/Y, sitting on Z = 0, like every other shape.
//
// Sizes a person picks (lengths, widths, tooth counts) are theirs. Sizes that have to match something bought
// (a washer, a motor's bolt square, a board's holes, a cell) come from the tables below, each with its source.
// Anything that has to fit or move has its printing gap as a field, so it can be tuned for a printer.
import * as replicad from 'replicad';
import { metric } from './threads';
import { gearOutline } from './gears';
import { maker } from './maker';

type S = any;
type P2 = [number, number];

// ---------- sizes from standards and data sheets ----------

/**
 * ISO 7089 plain washers: [hole, outside, thickness] in mm.
 * Source: the EN 7089 (= ISO 7089, DIN 125 A) table of the BOLTS parts library. M10's hole is ISO 7089's 10.5 mm,
 * which is also what McMaster-Carr sells as DIN 125 / ISO 7089; the BOLTS table prints 10.0 there.
 */
export const WASHERS: Record<string, [number, number, number]> = {
  '1.6': [1.7, 4, 0.3],
  '2': [2.2, 5, 0.3],
  '2.5': [2.7, 6, 0.5],
  '3': [3.2, 7, 0.5],
  '4': [4.3, 9, 0.8],
  '5': [5.3, 10, 1],
  '6': [6.4, 12, 1.6],
  '8': [8.4, 16, 1.6],
  '10': [10.5, 20, 2],
  '12': [13, 24, 2.5],
  '16': [17, 30, 3],
  '20': [21, 37, 3],
};

/**
 * NEMA stepper motor faces: [bolt square (hole to hole), pilot diameter, shaft diameter, screw size M] in mm.
 * Bolt square, pilot and shaft: the NEMA ICS 16 mounting table as given at pic.hallikainen.org (techref, NEMA sizes).
 * Screws: NEMA 11 takes M2.5 and NEMA 17 takes M3 in tapped holes (RepRap wiki, "NEMA Motor"); NEMA 23 has plain
 * 5 mm through holes (same page), so the plate takes M4, whose clearance hole passes through them.
 */
export const NEMA: Record<string, [number, number, number, number]> = {
  '11': [23, 22, 5, 2.5],
  '17': [31, 22, 5, 3],
  '23': [47.14, 38.1, 6.35, 4],
};

/** Hobby servo bodies: [length, width] in mm, from the TowerPro data sheets (SG90; MG996R). */
export const SERVOS: Record<string, [number, number]> = {
  sg90: [22.2, 11.8],
  mg996r: [40.7, 19.7],
};

/**
 * Circuit boards: outline and mounting holes (from the board's lower left corner), hole size and screw, in mm.
 * Raspberry Pi (Model B+ and later, 3, 4, 5): 85 × 56 board, holes 58 × 49 apart and 3.5 in from the edges,
 * 2.7 mm, for M2.5 (Raspberry Pi 5 mechanical drawing; Raspberry Pi Ltd).
 * Arduino Uno: 2.7 × 2.1 inch board; the three holes it shares with the Duemilanove, at (0.6, 2.0), (2.6, 1.4) and
 * (2.6, 0.3) inches from the Eagle layout (Ed Nisley, softsolder.com), 3.2 mm for M3. The Uno's fourth hole is left
 * out: no source in hand gives its place.
 */
export const BOARDS: Record<string, { w: number; d: number; holes: P2[]; hole: number; m: number }> = {
  pi: {
    w: 85,
    d: 56,
    holes: [
      [3.5, 3.5],
      [61.5, 3.5],
      [3.5, 52.5],
      [61.5, 52.5],
    ],
    hole: 2.7,
    m: 2.5,
  },
  uno: {
    w: 68.58,
    d: 53.34,
    holes: [
      [15.24, 50.8],
      [66.04, 35.56],
      [66.04, 7.62],
    ],
    hole: 3.2,
    m: 3,
  },
};

/**
 * Cylindrical cells: [diameter, length] in mm, the largest a cell of that size may be.
 * 18650: Panasonic NCR18650B data sheet, "Max. 18.5 mm" by "Max. 65.3 mm" with tube.
 * AA: IEC 60086 R6 / LR6, 14.5 mm by 50.5 mm at most (as in Panasonic's and Energizer's LR6 data sheets).
 */
export const CELLS: Record<string, [number, number]> = {
  '18650': [18.5, 65.3],
  aa: [14.5, 50.5],
};

/**
 * GT2 belt, 2 mm pitch: pitch line 0.254 mm outside the pulley, groove 0.764 mm deep and 1.494 mm wide.
 * From the parametric pulley script by droftarts (the GT2 2mm figures it gives for Gates' profile). The groove is
 * drawn as the round slot those two numbers make, not Gates' exact curve.
 */
export const GT2 = { pitch: 2, pld: 0.254, depth: 0.764, width: 1.494 };

// ---------- helpers ----------

const need = (v: any, what: string) => {
  if (!(+v > 0)) throw new Error(`${what} must be more than zero.`);
  return +v;
};
const atLeast = (v: any, what: string, min = 0) => {
  if (!(+v >= min)) throw new Error(`${what} can't be less than ${min}.`);
  return +v;
};
const poly = (p: number[][]) => {
  let q = replicad.draw(p[0] as P2);
  for (const x of p.slice(1)) q = q.lineTo(x as P2);
  return q.close();
};
const prism = (d: any, h: number): S => (d.sketchOnPlane('XY') as any).extrude(h);
/** A solid of revolution about Z from an (r, z) outline. */
const spin = (p: number[][]): S => (poly(p).sketchOnPlane('XZ') as any).revolve();
const cyl = (
  r: number,
  h: number,
  at: [number, number, number] = [0, 0, 0],
  d: [number, number, number] = [0, 0, 1],
): S => replicad.makeCylinder(r, h, at, d);
/** A straight hole down through everything at (x, y). */
const thru = (r: number, x = 0, y = 0, h = 1000): S => cyl(r, h, [x, y, -h / 2]);
/** The ISO tap drill for a metric screw: the size less the pitch, for screwing straight into plastic. */
const tapDrill = (m: number) => m - metric(m)[0];
/** The clearance hole for a metric screw (medium fit). */
const clear = (m: number) => metric(m)[5];
const hexagon = (flats: number) => replicad.drawPolysides(flats / Math.sqrt(3), 6);
const rad = (d: number) => (d * Math.PI) / 180;

/** Shape types this module builds. */
export const MECH = [
  // simple machines
  'linkbar',
  'fulcrum',
  'pulley',
  'wheel',
  'crank',
  // gears and motion
  'rack',
  'ringgear',
  'herringbone',
  'gt2pulley',
  'cam',
  'ratchet',
  'pawl',
  // shafts and bearings
  'collar',
  'coupler',
  'bushing',
  'clevispin',
  // fasteners
  'washer',
  'nuttrap',
  'magnet',
  'dowel',
  // joints and flex
  'balljoint',
  'flexhinge',
  // frames and brackets
  'bracket',
  'gridplate',
  'pipeclamp',
  // motors, boards and power
  'nemamount',
  'servopocket',
  'boardmount',
  'cellholder',
  // handles
  'pullhandle',
];

/** Builds a maker library part as an exact solid from its parameters. */
export function mech(type: string, p: any): S {
  switch (type) {
    case 'linkbar':
      return linkbar(p);
    case 'fulcrum': {
      const w = need(p.w, 'Base width'),
        h = need(p.h, 'Height'),
        d = need(p.d, 'Depth'),
        r = atLeast(p.hole, 'Pin hole') / 2,
        top = Math.max(r * 2 + 3, w * 0.14);
      if (r * 2 + 2 > h) throw new Error('The pin hole is too big for this height.');
      let s = poly([
        [-w / 2, 0],
        [w / 2, 0],
        [top / 2, h],
        [-top / 2, h],
      ]);
      // a round top for the bar to rock on
      s = s.fuse(replicad.drawCircle(top / 2).translate(0, h - top / 2));
      let b = (s.sketchOnPlane('XZ') as any).extrude(-d).translate([0, -d / 2, 0]) as S;
      if (r > 0) b = b.cut(cyl(r, d + 2, [0, -d / 2 - 1, h - top / 2], [0, 1, 0]));
      return b;
    }
    case 'pulley':
      return pulley(p);
    case 'wheel':
      return wheel(p);
    case 'crank': {
      const L = need(p.w, 'Arm length'),
        t = need(p.t, 'Thickness'),
        R = need(p.hub, 'Hub width') / 2,
        bore = atLeast(p.bore, 'Shaft') / 2 + (+p.gap || 0),
        H = atLeast(p.h, 'Handle length'),
        hr = need(p.grip, 'Handle width') / 2;
      if (bore >= R - 1) throw new Error('The shaft is too big for this hub.');
      const end = Math.max(hr + 2, R * 0.7);
      let arm = replicad
        .drawCircle(R)
        .fuse(replicad.drawCircle(end).translate(L, 0))
        .fuse(
          poly([
            [0, -R],
            [L, -end],
            [L, end],
            [0, R],
          ]),
        );
      let s = prism(arm, t);
      // the hub stands up on the shaft side, the handle on the other
      s = s.fuse(cyl(R, t * 1.6, [0, 0, -t * 0.6])).translate([0, 0, t * 0.6]);
      if (H > 0)
        s = s.fuse(
          spin([
            [0, 0],
            [hr, 0],
            [hr, H - hr * 0.3],
            [hr * 0.8, H],
            [0, H],
          ]).translate([L, 0, t * 1.6]),
        );
      if (bore > 0) s = s.cut(thru(bore));
      return s.translate([-L / 2, 0, 0]);
    }
    case 'rack':
      return rack(p);
    case 'ringgear': {
      const z = Math.round(need(p.teeth, 'Teeth')),
        m = need(p.module, 'Module'),
        h = need(p.h, 'Height'),
        rim = need(p.rim, 'Rim'),
        g = atLeast(p.gap, 'Backlash');
      if (z < 12) throw new Error('A ring gear needs at least 12 teeth.');
      const R = (m * z) / 2 + 1.25 * m + rim;
      // the teeth of a ring gear are the spaces of a spur gear with the same teeth
      let teeth = gearOutline(z, m);
      if (g > 0) teeth = teeth.offset(g);
      return prism(replicad.drawCircle(R).cut(teeth), h);
    }
    case 'herringbone': {
      const z = Math.round(need(p.teeth, 'Teeth')),
        m = need(p.module, 'Module'),
        h = need(p.h, 'Height'),
        b = atLeast(p.angle, 'Helix angle'),
        bore = atLeast(p.bore, 'Centre hole');
      if (b >= 60) throw new Error('Keep the helix angle under 60 degrees.');
      const rp = (m * z) / 2,
        ro = rp + m,
        twist = ((h / 2) * Math.tan(rad(b))) / rp,
        // The teeth are lofted through straight steps along the helix (a true twisted sweep takes seconds to join
        // at the middle). Enough steps that no point strays more than 0.01 mm from the true helix.
        K = Math.min(16, Math.max(1, Math.ceil(twist / (2 * Math.acos(1 - 0.01 / ro))))),
        secs: any[] = [];
      for (let i = 0; i <= 2 * K; i++)
        secs.push(
          (
            gearOutline(z, m, bore).rotate((twist * (1 - Math.abs(i - K) / K) * 180) / Math.PI, [0, 0]) as any
          ).sketchOnPlane('XY', (i / (2 * K)) * h),
        );
      let s = secs[0].loftWith(secs.slice(1), { ruled: true }) as S;
      if (bore > 0) s = s.cut(thru(bore / 2));
      return s;
    }
    case 'gt2pulley':
      return gt2(p);
    case 'cam':
      return cam(p);
    case 'ratchet': {
      const n = Math.round(need(p.teeth, 'Teeth')),
        R = need(p.w, 'Width') / 2,
        k = need(p.depth, 'Tooth depth'),
        h = need(p.h, 'Height'),
        bore = atLeast(p.bore, 'Centre hole') / 2;
      if (n < 6) throw new Error('A ratchet needs at least 6 teeth.');
      if (k >= R * 0.4) throw new Error('The teeth are too deep for this width.');
      if (bore >= R - k - 1) throw new Error('The centre hole is too wide.');
      // a straight drop on one side, a ramp up on the other: it turns one way only
      let s = prism(ramp(n, R, k), h);
      if (bore > 0) s = s.cut(thru(bore));
      return s;
    }
    case 'pawl': {
      const L = need(p.w, 'Length'),
        t = need(p.t, 'Width'),
        h = need(p.h, 'Height'),
        r = atLeast(p.hole, 'Pivot hole') / 2,
        k = need(p.depth, 'Tooth depth');
      if (r * 2 + 3 > t * 1.6) throw new Error('The pivot hole is too big for this pawl.');
      const end = t * 0.8;
      let d = replicad.drawCircle(end).fuse(
        poly([
          [0, -t / 2],
          [L - k, -t / 2],
          [L, -t / 2 - k],
          [L - k * 0.3, t / 2],
          [0, t / 2],
        ]),
      );
      if (r > 0) d = d.cut(replicad.drawCircle(r));
      return prism(d, h).translate([-L / 2, 0, 0]);
    }
    case 'collar': {
      const bore = need(p.bore, 'Shaft') / 2 + (+p.gap || 0),
        R = need(p.w, 'Width') / 2,
        h = need(p.h, 'Height'),
        m = atLeast(p.m, 'Set screw, M');
      if (bore >= R - 1.5) throw new Error('The shaft is too big for this collar.');
      let s = cyl(R, h).cut(thru(bore));
      if (m > 0) {
        if (tapDrill(m) > h - 1) throw new Error('The set screw is too big for this height.');
        s = s.cut(cyl(tapDrill(m) / 2, R + 2, [0, 0, h / 2], [1, 0, 0]));
      }
      return s;
    }
    case 'coupler': {
      const a = need(p.bore, 'Shaft A') / 2 + (+p.gap || 0),
        b = need(p.bore2, 'Shaft B') / 2 + (+p.gap || 0),
        R = need(p.w, 'Width') / 2,
        h = need(p.h, 'Length'),
        m = atLeast(p.m, 'Set screws, M');
      if (Math.max(a, b) >= R - 1.5) throw new Error('A shaft is too big for this coupler.');
      let s = cyl(R, h)
        .cut(cyl(a, h / 2 + 0.5, [0, 0, -1]))
        .cut(cyl(b, h / 2 + 1, [0, 0, h / 2 - 0.5]));
      if (m > 0) for (const z of [h / 4, (h * 3) / 4]) s = s.cut(cyl(tapDrill(m) / 2, R + 2, [0, 0, z], [1, 0, 0]));
      return s;
    }
    case 'bushing': {
      const r = need(p.bore, 'Shaft') / 2 + (+p.gap || 0),
        R = need(p.w, 'Width') / 2,
        h = need(p.h, 'Length'),
        F = atLeast(p.flange, 'Flange'),
        ft = Math.min(Math.max(1, h * 0.18), 3);
      if (r >= R - 0.6) throw new Error('The shaft is too big for this bushing.');
      const out: P2[] =
        F > 0
          ? [
              [r, 0],
              [R + F, 0],
              [R + F, ft],
              [R, ft],
              [R, h],
              [r, h],
            ]
          : [
              [r, 0],
              [R, 0],
              [R, h],
              [r, h],
            ];
      return spin(out);
    }
    case 'clevispin': {
      const r = need(p.w, 'Pin width') / 2,
        L = need(p.h, 'Grip length'),
        H = need(p.head, 'Head width') / 2,
        ch = atLeast(p.cross, 'Cross hole') / 2;
      if (H <= r) throw new Error('The head has to be wider than the pin.');
      const ht = Math.max(1, r * 0.8),
        tail = ch > 0 ? ch * 2 + 2.5 : 0,
        c = Math.min(0.5, r * 0.3);
      let s = spin([
        [0, 0],
        [r - c, 0],
        [r, c],
        [r, L + tail],
        [H, L + tail],
        [H, L + tail + ht],
        [0, L + tail + ht],
      ]);
      if (ch > 0) {
        if (ch * 2 > r * 1.4) throw new Error('The cross hole is too big for this pin.');
        s = s.cut(cyl(ch, r * 2 + 2, [-r - 1, 0, tail / 2], [1, 0, 0]));
      }
      return s;
    }
    case 'washer': {
      const W = WASHERS[String(p.size)];
      if (!W) throw new Error('Pick a washer size from the list.');
      return cyl(W[1] / 2, W[2]).cut(thru(W[0] / 2));
    }
    case 'nuttrap': {
      const m = need(p.m, 'Nut, M'),
        T = metric(m),
        g = atLeast(p.gap, 'Extra room'),
        depth = (+p.depth || T[2]) + g,
        f = T[1] + g * 2,
        under = need(p.under, 'Screw room'),
        slot = p.style === 'slot',
        // a slotted nut sits part way down with the screw room above it too; an open one sits at the face
        above = slot ? under : 0,
        total = under + depth + above;
      let s = prism(hexagon(f).rotate(30), depth).translate([0, 0, under]);
      if (slot) s = s.fuse(replicad.makeBox([0, -f / 2, under], [f * 4, f / 2, under + depth]));
      return s.fuse(cyl(clear(m) / 2, total + 0.01));
    }
    case 'magnet': {
      const d = need(p.w, 'Magnet width'),
        t = need(p.h, 'Magnet thickness'),
        g = atLeast(p.gap, 'Extra room', -1);
      if (d + g * 2 <= 0) throw new Error('The extra room is too tight for this magnet.');
      return cyl(d / 2 + g, t + Math.max(0, g) + 0.01);
    }
    case 'dowel': {
      const r = need(p.w, 'Width') / 2 - (+p.gap || 0),
        L = need(p.h, 'Length'),
        c = Math.min(0.6, r * 0.4, L / 4);
      if (r <= 0) throw new Error('The printing gap is bigger than the dowel.');
      return spin([
        [0, 0],
        [r - c, 0],
        [r, c],
        [r, L - c],
        [r - c, L],
        [0, L],
      ]);
    }
    case 'balljoint':
      return balljoint(p);
    case 'flexhinge': {
      const w = need(p.w, 'Width'),
        pad = need(p.d, 'Pad length'),
        t = need(p.t, 'Pad thickness'),
        web = need(p.web, 'Web thickness'),
        L = need(p.span, 'Bend length');
      if (web >= t) throw new Error('The web has to be thinner than the pads.');
      const prof = poly([
        [-L / 2 - pad, 0],
        [L / 2 + pad, 0],
        [L / 2 + pad, t],
        [L / 2, t],
        [L / 2 - Math.min(L * 0.2, t), web],
        [-L / 2 + Math.min(L * 0.2, t), web],
        [-L / 2, t],
        [-L / 2 - pad, t],
      ]);
      return (prof.sketchOnPlane('XZ') as any).extrude(-w).translate([0, -w / 2, 0]);
    }
    case 'bracket':
      return bracket(p);
    case 'gridplate': {
      const w = need(p.w, 'Width'),
        d = need(p.d, 'Depth'),
        t = need(p.t, 'Thickness'),
        P = need(p.pitch, 'Hole spacing'),
        r = atLeast(p.hole, 'Hole') / 2;
      if (r * 2 >= P - 1) throw new Error('The holes are too big for their spacing.');
      const nx = Math.floor((w - P * 0.5) / P) + 1,
        ny = Math.floor((d - P * 0.5) / P) + 1;
      if (nx * ny > 400) throw new Error('That is over 400 holes. Use a wider spacing or a smaller plate.');
      let d2 = replicad.drawRoundedRectangle(w, d, Math.min(P / 2, w / 4, d / 4));
      if (r > 0)
        for (let i = 0; i < nx; i++)
          for (let j = 0; j < ny; j++)
            d2 = d2.cut(replicad.drawCircle(r).translate((i - (nx - 1) / 2) * P, (j - (ny - 1) / 2) * P));
      return prism(d2, t);
    }
    case 'pipeclamp': {
      const D = need(p.size, 'Pipe width') / 2 + (+p.gap || 0),
        t = need(p.t, 'Thickness'),
        w = need(p.w, 'Width'),
        m = atLeast(p.m, 'Screws, M'),
        foot = Math.max(m > 0 ? metric(m)[6] + 3 : 6, 6);
      const out = replicad
        .drawCircle(D + t)
        .cut(replicad.drawCircle(D))
        .cut(replicad.drawRectangle((D + t) * 2 + 2, D + t + 1).translate(0, -(D + t + 1) / 2));
      let prof = out
        .fuse(replicad.drawRectangle(t + foot, t).translate(D + (t + foot) / 2, t / 2))
        .fuse(replicad.drawRectangle(t + foot, t).translate(-D - (t + foot) / 2, t / 2));
      // stand it up: the curve over the pipe, the feet on the bed
      let s = (prof.sketchOnPlane('XZ') as any).extrude(-w).translate([0, -w / 2, 0]) as S;
      if (m > 0) for (const sd of [-1, 1]) s = s.cut(cyl(clear(m) / 2, t + 2, [sd * (D + t + foot / 2), 0, -1]));
      return s;
    }
    case 'nemamount':
      return nemamount(p);
    case 'servopocket': {
      const S = SERVOS[p.size];
      if (!S) throw new Error('Pick a servo from the list.');
      const g = atLeast(p.gap, 'Extra room'),
        h = need(p.h, 'Depth');
      let s = replicad.makeBaseBox(S[0] + g * 2, S[1] + g * 2, h + 0.01) as S;
      // a notch at one end for the wires
      if (p.wire !== 'no')
        s = s.fuse(replicad.makeBox([S[0] / 2 + g - 0.5, -2.5, 0], [S[0] / 2 + g + 4, 2.5, h + 0.01]));
      return s;
    }
    case 'boardmount':
      return boardmount(p);
    case 'cellholder':
      return cellholder(p);
    case 'pullhandle': {
      const span = need(p.w, 'Screw spacing'),
        H = need(p.h, 'Height'),
        r = need(p.grip, 'Grip width') / 2,
        m = atLeast(p.m, 'Screws, M'),
        post = Math.max(r * 1.1, m > 0 ? tapDrill(m) / 2 + 2 : 0);
      if (H <= r * 2) throw new Error('The handle has to be taller than its grip.');
      let s = cyl(post, H - r, [-span / 2, 0, 0])
        .fuse(cyl(post, H - r, [span / 2, 0, 0]))
        .fuse(cyl(r, span, [-span / 2, 0, H - r], [1, 0, 0]))
        .fuse(replicad.makeSphere(r).translate([-span / 2, 0, H - r]))
        .fuse(replicad.makeSphere(r).translate([span / 2, 0, H - r]));
      if (m > 0)
        for (const sd of [-1, 1]) s = s.cut(cyl(tapDrill(m) / 2, Math.min(H - r, m * 3), [(sd * span) / 2, 0, -1]));
      return s;
    }
  }
  throw new Error('Unknown library part.');
}

// ---------- the bigger ones ----------

/** A flat bar with round ends and evenly spaced holes: a lever, a linkage arm, a construction strip. */
function linkbar(p: any): S {
  const L = need(p.w, 'Hole to hole'),
    w = need(p.d, 'Width'),
    t = need(p.t, 'Thickness'),
    n = Math.max(2, Math.round(+p.holes || 2)),
    r = atLeast(p.hole, 'Hole size') / 2;
  if (r * 2 >= w - 1) throw new Error('The holes are too big for this width.');
  if (n > 2 && L / (n - 1) <= r * 2 + 0.8) throw new Error('The holes would run into each other.');
  let d = replicad.drawRoundedRectangle(L + w, w, w / 2 - 0.001);
  for (let i = 0; i < n && r > 0; i++) d = d.cut(replicad.drawCircle(r).translate(-L / 2 + (i * L) / (n - 1), 0));
  return prism(d, t);
}

/** A grooved wheel for a rope, cord or V-belt, with a hub and a centre hole. */
function pulley(p: any): S {
  const R = need(p.w, 'Width') / 2,
    h = need(p.h, 'Thickness'),
    c = need(p.cord, 'Cord width'),
    bore = atLeast(p.bore, 'Centre hole') / 2,
    hub = atLeast(p.hub, 'Hub');
  if (c >= h - 1) throw new Error('The cord is too thick for this pulley.');
  if (c >= R) throw new Error('The cord is too thick for this width.');
  if (bore >= R - c - 1.5) throw new Error('The centre hole is too wide.');
  const z = h / 2,
    lip = (h - c) / 2;
  let out: P2[];
  if (p.groove === 'v') {
    const a = rad((+p.angle || 40) / 2),
      deep = Math.min(c / 2 / Math.tan(a), R * 0.45);
    out = [
      [bore, 0],
      [R, 0],
      [R, lip],
      [R - deep, z],
      [R, h - lip],
      [R, h],
      [bore, h],
    ];
    if (lip < 0.4) throw new Error('The groove leaves no rim. Make the pulley thicker.');
    let s = spin(out);
    if (hub > 0)
      s = s.fuse(
        spin([
          [bore, h],
          [Math.max(bore + 2, R * 0.35), h],
          [Math.max(bore + 2, R * 0.35), h + hub],
          [bore, h + hub],
        ]),
      );
    return s;
  }
  // a round groove that a cord sits half way into
  let s = spin([
    [bore, 0],
    [R, 0],
    [R, h],
    [bore, h],
  ]).cut(torus(R, c / 2, z));
  if (hub > 0)
    s = s.fuse(
      spin([
        [bore, h],
        [Math.max(bore + 2, R * 0.35), h],
        [Math.max(bore + 2, R * 0.35), h + hub],
        [bore, h + hub],
      ]),
    );
  return s;
}
const torus = (R: number, r: number, z: number): S =>
  (replicad.drawCircle(r).translate(R, z).sketchOnPlane('XZ') as any).revolve();

/** A wheel: tyre groove for an O-ring, lightening holes between rim and hub, a hub and a centre hole. */
function wheel(p: any): S {
  const R = need(p.w, 'Width') / 2,
    h = need(p.h, 'Thickness'),
    bore = atLeast(p.bore, 'Centre hole') / 2,
    o = atLeast(p.cord, 'O-ring cord'),
    n = Math.max(0, Math.round(+p.spokes || 0)),
    hubR = Math.max(bore + 3, R * 0.28);
  if (bore >= hubR - 1) throw new Error('The centre hole is too wide.');
  if (o >= h - 1) throw new Error('The O-ring is too thick for this wheel.');
  let s = cyl(R, h);
  if (o > 0) s = s.cut(torus(R, o / 2, h / 2));
  const rim = Math.max(2, R * 0.12) + o / 2,
    inner = R - rim;
  if (n >= 3 && inner - hubR > 3) {
    // round holes between the spokes keep it light and stiff
    const mid = (inner + hubR) / 2,
      rr = Math.min((inner - hubR) / 2 - 0.8, mid * Math.sin(Math.PI / n) - 1.6);
    if (rr > 1)
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        s = s.cut(thru(rr, mid * Math.cos(a), mid * Math.sin(a)));
      }
  }
  if (bore > 0) s = s.cut(thru(bore));
  return s;
}

/** A gear rack: straight teeth that a spur gear of the same module rolls along. Pitch line at Y = 0, teeth up. */
function rack(p: any): S {
  const n = Math.round(need(p.teeth, 'Teeth')),
    m = need(p.module, 'Module'),
    h = need(p.h, 'Face width'),
    base = need(p.base, 'Back'),
    P = Math.PI * m,
    ad = m,
    de = 1.25 * m,
    tn = Math.tan(rad(20)),
    // half a tooth's width at the pitch line is P/4; the flanks lean 20 degrees
    hw = (y: number) => P / 4 - y * tn;
  if (n < 2) throw new Error('A rack needs at least 2 teeth.');
  const L = n * P,
    x0 = -L / 2,
    pts: P2[] = [[x0, -de - base]];
  pts.push([x0 + L, -de - base]);
  for (let i = n - 1; i >= 0; i--) {
    const c = x0 + (i + 0.5) * P;
    // right side of the tooth valley, the tooth, the left side
    pts.push([c + hw(-de), -de], [c + hw(ad), ad], [c - hw(ad), ad], [c - hw(-de), -de]);
  }
  pts.push([x0, -de]);
  // the first and last half-valleys end flat at the root
  const clean = pts.map(([x, y]): P2 => [Math.min(Math.max(x, x0), x0 + L), y]);
  return prism(poly(clean), h);
}

/** A GT2 (2 mm pitch) timing pulley: teeth, belt width, flanges, hub and set screw. */
function gt2(p: any): S {
  const n = Math.round(need(p.teeth, 'Teeth')),
    bw = need(p.belt, 'Belt width'),
    bore = atLeast(p.bore, 'Shaft') / 2 + (+p.gap || 0),
    hub = atLeast(p.hub, 'Hub length'),
    m = atLeast(p.m, 'Set screw, M');
  if (n < 10) throw new Error('GT2 pulleys need at least 10 teeth.');
  const PD = (n * GT2.pitch) / Math.PI,
    OD = PD - 2 * GT2.pld,
    gr = GT2.width / 2,
    gc = OD / 2 - GT2.depth + gr,
    fl = 1,
    FR = OD / 2 + 1.6,
    HR = Math.max(bore + 3.5, Math.min(OD / 2 - 1, bore + 5)),
    w = bw + 1;
  if (bore >= OD / 2 - GT2.depth - 1) throw new Error('The shaft is too big for this many teeth.');
  let d = replicad.drawCircle(OD / 2);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    d = d.cut(replicad.drawCircle(gr).translate(gc * Math.cos(a), gc * Math.sin(a)));
  }
  let s = prism(d, w).translate([0, 0, fl]);
  s = s.fuse(cyl(FR, fl)).fuse(cyl(FR, fl, [0, 0, fl + w]));
  if (hub > 0) s = s.fuse(cyl(HR, hub, [0, 0, fl * 2 + w]));
  if (bore > 0) s = s.cut(thru(bore));
  if (m > 0 && hub > 0) {
    if (tapDrill(m) > hub - 1) throw new Error('The set screw is too big for this hub.');
    s = s.cut(cyl(tapDrill(m) / 2, HR + 2, [0, 0, fl * 2 + w + hub / 2], [1, 0, 0]));
  }
  return s;
}

/** A cam: the shape turns round on its shaft and pushes a follower up and down. */
function cam(p: any): S {
  const r0 = need(p.base, 'Base size') / 2,
    lift = need(p.lift, 'Lift'),
    h = need(p.h, 'Thickness'),
    bore = atLeast(p.bore, 'Centre hole') / 2,
    N = 144;
  if (bore >= r0 - 1) throw new Error('The centre hole is too wide for the base size.');
  let d: any;
  if (p.style === 'eccentric') d = replicad.drawCircle(r0 + lift / 2).translate(lift / 2, 0);
  else {
    const r = (t: number) =>
      p.style === 'heart'
        ? // rises steadily for half a turn and falls steadily for the other half
          r0 + lift * (t <= Math.PI ? t / Math.PI : 2 - t / Math.PI)
        : p.style === 'snail'
          ? // rises steadily all the way round, then drops
            r0 + (lift * t) / (Math.PI * 2)
          : // a smooth rise and fall
            r0 + (lift * (1 - Math.cos(t))) / 2;
    const pts: P2[] = [];
    for (let i = 0; i < N; i++) {
      const t = (i / N) * Math.PI * 2;
      pts.push([r(t) * Math.cos(t), r(t) * Math.sin(t)]);
    }
    // the snail's drop is the straight line from the last point back to the first
    d = poly(pts);
  }
  let s = prism(d, h);
  if (bore > 0) s = s.cut(thru(bore));
  return s;
}

/** A ratchet wheel's outline: n teeth, each a straight drop and a ramp. */
function ramp(n: number, R: number, k: number) {
  const pts: P2[] = [],
    step = (Math.PI * 2) / n;
  for (let i = 0; i < n; i++) {
    const a = i * step;
    pts.push([(R - k) * Math.cos(a), (R - k) * Math.sin(a)]);
    pts.push([R * Math.cos(a + step * 0.02), R * Math.sin(a + step * 0.02)]);
  }
  return poly(pts);
}

/** A ball joint: a ball on a stem, or the socket it snaps into. */
function balljoint(p: any): S {
  const R = need(p.w, 'Ball width') / 2,
    g = atLeast(p.gap, 'Moving gap'),
    stem = need(p.stem, 'Stem length'),
    sr = Math.max(R * 0.45, 1.2);
  if (p.style === 'socket') {
    const Ri = R + g,
      wall = Math.max(1.6, R * 0.3),
      Ro = Ri + wall,
      H = Ri * 1.55 + wall;
    let s = cyl(Ro, H).cut(replicad.makeSphere(Ri).translate([0, 0, wall + Ri]));
    // the mouth is a little narrower than the ball, and slit so it springs open
    s = s.cut(cyl(Ri * 0.86, H, [0, 0, wall + Ri]));
    for (let i = 0; i < 4; i++)
      s = s.cut(
        replicad
          .makeBox([-0.6, 0, wall + Ri * 0.6], [0.6, Ro + 1, H + 1])
          .rotate(i * 90 + 45, [0, 0, 0], [0, 0, 1]) as S,
      );
    return s.fuse(cyl(Ro * 0.8, stem, [0, 0, -stem])).translate([0, 0, stem]);
  }
  const base = Math.max(sr * 2.2, R * 1.2);
  return cyl(base, Math.min(2, stem * 0.3))
    .fuse(cyl(sr, stem + R * 0.5))
    .fuse(replicad.makeSphere(R).translate([0, 0, stem + R]));
}

/** An L bracket with a corner gusset and screw holes in both legs. */
function bracket(p: any): S {
  const a = need(p.w, 'Leg A'),
    b = need(p.h, 'Leg B'),
    w = need(p.d, 'Width'),
    t = need(p.t, 'Thickness'),
    m = atLeast(p.m, 'Screws, M'),
    n = Math.max(1, Math.round(+p.holes || 1)),
    gus = p.gusset !== 'no';
  if (t * 2 >= Math.min(a, b)) throw new Error('The legs are too short for this thickness.');
  let s = replicad.makeBox([0, -w / 2, 0], [a, w / 2, t]).fuse(replicad.makeBox([0, -w / 2, 0], [t, w / 2, b])) as S;
  if (gus) {
    const k = Math.min(a, b) * 0.55,
      gt = Math.min(t, w * 0.3);
    s = s.fuse(
      (
        poly([
          [t, t],
          [t + k, t],
          [t, t + k],
        ]).sketchOnPlane('XZ') as any
      )
        .extrude(-gt)
        .translate([0, -gt / 2, 0]),
    );
  }
  if (m > 0) {
    const r = clear(m) / 2,
      // holes keep clear of the gusset: either side of it, or down the middle if there's no gusset
      ys = gus ? [-w / 4 - Math.min(t, w * 0.3) / 4, w / 4 + Math.min(t, w * 0.3) / 4] : [0],
      at = (L: number) => Array.from({ length: n }, (_, i) => t + ((L - t) * (i + 1)) / (n + 1));
    if (r * 2 + 1 > w / (gus ? 2 : 1) - 1) throw new Error('The screws are too big for this width.');
    for (const x of at(a)) for (const y of ys) s = s.cut(cyl(r, t + 2, [x, y, -1]));
    for (const z of at(b)) for (const y of ys) s = s.cut(cyl(r, t + 2, [-1, y, z], [1, 0, 0]));
  }
  return s.translate([-a / 2, 0, 0]);
}

/** A plate that holds a NEMA stepper: pilot hole, bolt square (plain or slotted for belt tension), optional foot. */
function nemamount(p: any): S {
  const N = NEMA[String(p.size)];
  if (!N) throw new Error('Pick a motor size from the list.');
  const [sq, pilot, , m] = N,
    t = need(p.t, 'Thickness'),
    g = atLeast(p.gap, 'Extra room'),
    slot = atLeast(p.slot, 'Slot length'),
    r = clear(m) / 2,
    W = sq + r * 2 + 8;
  let d = replicad.drawRoundedRectangle(W, W, 3).cut(replicad.drawCircle(pilot / 2 + g));
  for (const x of [-sq / 2, sq / 2])
    for (const y of [-sq / 2, sq / 2])
      d = d.cut(
        slot > 0
          ? replicad.drawRoundedRectangle(slot + r * 2, r * 2, r - 0.001).translate(x, y)
          : replicad.drawCircle(r).translate(x, y),
      );
  if (slot > 0) d = d.cut(replicad.drawRoundedRectangle(slot + pilot + g * 2, pilot + g * 2, pilot / 2 + g - 0.001));
  let s = prism(d, t);
  if (p.style === 'foot') {
    // stand the plate up on a foot with two screw holes, for mounting the motor sideways
    const fm = Math.max(3, m),
      fr = clear(fm) / 2,
      F = 18 + fr * 2;
    s = s.rotate(90, [0, 0, 0], [1, 0, 0]).translate([0, t / 2, W / 2]);
    let foot = replicad.makeBox([-W / 2, -F + t / 2, 0], [W / 2, t / 2, t]) as S;
    for (const x of [-W / 3, W / 3]) foot = foot.cut(cyl(fr, t + 2, [x, -F / 2 + t / 2 - 1, -1]));
    s = s.fuse(foot).translate([0, (F - t) / 2, 0]);
  }
  return s;
}

/** A base plate with standoffs on a board's mounting holes. */
function boardmount(p: any): S {
  const B = BOARDS[p.board];
  if (!B) throw new Error('Pick a board from the list.');
  const t = need(p.t, 'Plate thickness'),
    H = need(p.h, 'Standoff height'),
    e = atLeast(p.margin, 'Border'),
    W = B.w + e * 2,
    D = B.d + e * 2;
  let s = prism(replicad.drawRoundedRectangle(W, D, Math.min(4, e + 3)), t);
  for (const [x, y] of B.holes) {
    const st = (maker('standoff', { m: B.m, w: B.m * 2.6, h: H, flare: 1, style: 'screw' }) as S).translate([
      x - B.w / 2,
      y - B.d / 2,
      t,
    ]);
    s = s.fuse(st);
  }
  return s;
}

/** A cradle for cylindrical cells side by side, with slots at each end for contact strips. */
function cellholder(p: any): S {
  const C = CELLS[String(p.cell)];
  if (!C) throw new Error('Pick a cell size from the list.');
  const n = Math.max(1, Math.round(need(p.count, 'Cells'))),
    g = atLeast(p.gap, 'Extra room'),
    wall = need(p.t, 'Wall'),
    r = C[0] / 2 + g,
    L = C[1] + g * 2 + 2 * need(p.ends, 'Contact room'),
    pitch = r * 2 + wall,
    W = n * pitch + wall,
    Lx = L + wall * 2,
    H = wall + r * 1.3;
  let s = replicad.makeBox([-Lx / 2, -W / 2, 0], [Lx / 2, W / 2, H]) as S;
  for (let i = 0; i < n; i++) {
    const y = -W / 2 + wall + r + i * pitch;
    s = s
      .cut(cyl(r, L, [-L / 2, y, wall + r], [1, 0, 0]))
      .cut(replicad.makeBox([-L / 2, y - r, wall + r], [L / 2, y + r, H + 1]));
    // a slot at each end for a contact strip, and a gap under it for the wire
    for (const sd of [-1, 1])
      s = s.cut(
        replicad.makeBox(
          [sd * (L / 2 + wall * 0.45) - 0.6, y - r * 0.6, wall * 0.6],
          [sd * (L / 2 + wall * 0.45) + 0.6, y + r * 0.6, H + 1],
        ),
      );
  }
  return s;
}
