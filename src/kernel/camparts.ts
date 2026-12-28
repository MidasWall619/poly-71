// Camera mounts with no published drawing to work from, built from measurements that several independent sources
// agree on. Each size says where it comes from and how far apart the sources were. The geometry is our own:
// only the sizes are taken, never anyone's model.
import * as replicad from 'replicad';
import { metric } from './threads';

type S = any;

/**
 * Sony E-mount, lens side (the part that goes into an E-mount camera), in mm and degrees, measured off four 3D
 * printed adapters by different makers that are known to fit (an F-mount and an M42 adapter sharing one maker's
 * E-mount; a Canon FD adapter; a Nikonos adapter; a Konica AR adapter), all on GitHub in CullenJWilliams/Modeling.
 * Heights are from the flange face, the ring that sits against the camera.
 * - shoulder: radius 23.20 to 23.37, rising 1.0 to 1.1
 * - nose: radius 21.70 to 21.81
 * - lugs: 3, reaching radius 23.10 to 23.31; the side that bears on the camera's lip 3.56 to 3.78 from the
 *   flange face, the far side 4.74 to 5.30 (a printed E-mount bayonet "takes 5mm", as a ZWO adapter's maker puts it)
 * - lug layout: a narrow lug 44.7 to 46.2° wide, then (turning anticlockwise, seen from the lug side) a wide lug
 *   52 to 55.8° wide 133.7 to 138.1° on, then another 51.9 to 55° wide 116.5 to 124.7° further on
 * - lock pin hole in the flange face: 2.9 to 4.7 across, 26.46 to 27.13 from the axis, 80.7 to 84.4° on from the
 *   narrow lug's middle, about 2.5 deep
 * The values below are the middle of each range.
 */
export const E_LENS = {
  shoulder: 23.28,
  shoulderH: 1.05,
  nose: 21.75,
  lugR: 23.2,
  lugFrom: 3.65,
  lugTo: 5.05,
  lugs: [
    [0, 46],
    [136, 54],
    [256, 54],
  ] as [number, number][],
  lockR: 26.9,
  lockAt: 82.5,
  lockD: 3.6,
  lockDepth: 2.5,
};

/**
 * Pentax K-mount, camera side (the part a K-mount lens goes into), in mm and degrees. Heights are down from the
 * mount face the lens sits on.
 * From GOST 24692-81, the Soviet K-mount standard (camera sheet, and the lens sheet it must fit): flange distance
 * 45.5, bore Ø48.5 H7 (the lens's lugs are Ø48.5 f8), the lens's nose Ø44.8 at most, lens lugs 0.8 ± 0.05 thick
 * with their camera side 3.65 from the lens's flange face, and at least 5 deep behind the face.
 * Matched by three printed K-mount parts by different makers (alnwlsn's OpenSCAD PK adapter on GitHub, and two
 * rear lens caps used in bdobyns/3d-small-projects): bore radius 24.28 to 24.36, lip inner radius 22.42 to 22.99,
 * lip's back 3.6 to 4.0 deep, three lips 120° apart. Pentax's lens turns about 70° to lock (Wikipedia).
 * The three disagree on how wide each lip is (one has 53, 63 and 29°, one three of 46°, one 61, 45 and 67°); what
 * they share is gaps of at least 60.5° for the lens's lugs to pass. The lips here are 58° with 62° gaps, which
 * leaves a lug of up to 60° room to pass and holds it after the 70° turn. That part is a fit to the measurements,
 * not a measurement.
 */
export const K_BODY = {
  flange: 45.5,
  bore: 24.3,
  lip: 22.5,
  lipFront: 1.0,
  lipBack: 3.65,
  depth: 5,
  gap: 62,
};

/**
 * The GoPro mount, in mm, from five independent sources that agree: prongs 3.0 thick (3.02 measured by blueagle on
 * Printables; 3 in ridercz/GoProScad and j-h-a/go-pro-mounts; about 3.0 in QIDI's guide), gaps 3.1 between them
 * (3.12 measured; 3.1 to 3.5 in QIDI's guide; the CAD libraries draw 3.5, wider for printing), round ends 15
 * across (14.88 measured; 14.9 and 15 in the libraries) and an M5 bolt (5.09 measured; 5.3 and 5.5 holes for
 * printing).
 */
export const GOPRO = { prong: 3, gap: 3.1, ring: 15, bolt: 5 };

const need = (v: any, what: string) => {
  if (!(+v > 0)) throw new Error(`${what} must be more than zero.`);
  return +v;
};
const atLeast = (v: any, what: string, min = 0) => {
  if (!(+v >= min)) throw new Error(`${what} can't be less than ${min}.`);
  return +v;
};
const deg = Math.PI / 180;
const cyl = (
  r: number,
  h: number,
  at: [number, number, number] = [0, 0, 0],
  d: [number, number, number] = [0, 0, 1],
): S => replicad.makeCylinder(r, h, at, d);
const tube = (r1: number, r0: number, z0: number, z1: number): S =>
  cyl(r1, z1 - z0, [0, 0, z0]).cut(cyl(r0, z1 - z0 + 2, [0, 0, z0 - 1]));
/** A ring sector from angle a (degrees) spanning w, between radii r0 and r1, from z0 to z1. */
function sector(r0: number, r1: number, a: number, w: number, z0: number, z1: number): S {
  const n = Math.max(4, Math.ceil(w / 3)),
    pts: [number, number][] = [];
  for (let i = 0; i <= n; i++)
    pts.push([r1 * Math.cos((a + (w * i) / n) * deg), r1 * Math.sin((a + (w * i) / n) * deg)]);
  for (let i = n; i >= 0; i--)
    pts.push([r0 * Math.cos((a + (w * i) / n) * deg), r0 * Math.sin((a + (w * i) / n) * deg)]);
  let d = replicad.draw(pts[0]);
  for (const p of pts.slice(1)) d = d.lineTo(p);
  return (d.close().sketchOnPlane('XY', z0) as any).extrude(z1 - z0);
}

/** The E-mount's shoulder, nose and lugs standing on z = base, and the lock pin hole to cut down into the face. */
function eNose(base: number): { nose: S; lock: S } {
  const E = E_LENS;
  let nose = cyl(E.shoulder, E.shoulderH, [0, 0, base]).fuse(cyl(E.nose, E.lugTo, [0, 0, base]));
  for (const [a, w] of E.lugs)
    nose = nose.fuse(sector(E.nose - 0.3, E.lugR, a - w / 2, w, base + E.lugFrom, base + E.lugTo));
  const la = E.lockAt * deg;
  return {
    nose,
    lock: cyl(E.lockD / 2, E.lockDepth + 0.01, [E.lockR * Math.cos(la), E.lockR * Math.sin(la), base - E.lockDepth]),
  };
}
function eChecks(R: number, bore: number) {
  const E = E_LENS;
  if (R < E.lockR + E.lockD / 2 + 1)
    throw new Error(
      `Make it at least ${(2 * (E.lockR + E.lockD / 2 + 1)).toFixed(1)} mm across, to hold the E-mount's lock pin hole.`,
    );
  if (bore >= E.nose - 0.8)
    throw new Error(
      `The light hole has to be smaller than the E-mount nose: under ${(2 * (E.nose - 0.8)).toFixed(1)} mm across.`,
    );
}

/** E-mount lens side, its flange face at z = base, lugs up. */
export function eLens(base: number, R: number, bore: number): S {
  eChecks(R, bore);
  if (base < E_LENS.lockDepth + 0.5)
    throw new Error(`Make the flange at least ${E_LENS.lockDepth + 0.5} mm thick, to take the lock pin hole.`);
  const { nose, lock } = eNose(base);
  return cyl(R, base)
    .fuse(nose)
    .cut(lock)
    .cut(cyl(bore, base + E_LENS.lugTo + 2, [0, 0, -1]));
}

/**
 * Fronts the Sony E adapter can have, with the flange distance (mm) each lens needs, from the lens's flange face to
 * the sensor: Pentax K 45.46; M42 × 1 screw 45.46 (Wikipedia gives 45.5); T-mount M42 × 0.75, 55 (Wikipedia,
 * "T-mount"); or an open face at a flange distance you set, to build anything else onto.
 */
export const E_FRONTS: Record<string, { flange: number; thread?: [number, number] }> = {
  k: { flange: 45.46 },
  m42: { flange: 45.46, thread: [42, 1] },
  t2: { flange: 55, thread: [42, 0.75] },
  open: { flange: 0 },
};
/** How long the adapter's screw thread is: enough for the lens to sit firm. Lens threads run 4 to 6 mm or so. */
export const E_THREAD_LEN = 6;
/** The depth of an internal thread for pitch P: ISO 68-1's basic triangle, 5/8 of 0.866 P. */
const minorR = (d: number, P: number) => d / 2 - 0.54127 * P;

/**
 * A Sony E camera adapter in one piece: E-mount lugs at the bottom and, on top, a front for a lens or anything
 * else, its face exactly (flange distance − 18) mm above the E-mount's flange face, so a lens still focuses to
 * infinity. Threaded fronts are left at the thread's inner size here; the mesh cuts the real thread (adapterThread).
 */
export function eAdapter(p: any): S {
  const F = E_FRONTS[p.front || 'k'];
  if (!F) throw new Error('Pick a front from the list.');
  const R = need(p.w, 'Width') / 2,
    bore = need(p.bore, 'Light hole') / 2;
  eChecks(R, bore);
  const flange = p.front === 'open' ? need(p.flange, 'Flange distance') : F.flange,
    E = E_LENS,
    L = flange - 18;
  if (L < 3)
    throw new Error(
      'That flange distance is too short to adapt to Sony E: it needs at least 21 mm, Sony E itself is 18 mm.',
    );
  // the E-mount turned over (about X, which keeps its layout as seen from its lug side), lugs down to z = 0
  const { nose, lock } = eNose(0),
    flip = (x: S) => x.rotate(180, [0, 0, 0], [1, 0, 0]).translate([0, 0, E.lugTo]);
  let top: S;
  if (p.front === 'k') top = kBody(L, R, bore, need(p.gap, 'Lug gaps'), atLeast(p.fit, 'Lip gap'));
  else if (F.thread) {
    const [d, P] = F.thread,
      tl = Math.min(E_THREAD_LEN, L - 1);
    if (R < d / 2 + 2.5) throw new Error(`Make it at least ${d + 5} mm across, to hold the ${d} mm thread.`);
    top = cyl(R, L).cut(cyl(minorR(d, P), tl + 0.01, [0, 0, L - tl]));
  } else top = cyl(R, L);
  return top
    .translate([0, 0, E.lugTo])
    .fuse(flip(nose))
    .cut(flip(lock))
    .cut(cyl(bore, L + E.lugTo + 2, [0, 0, -1]));
}
/** The thread an adapter's mesh has cut into its front: [size, pitch, length, height of the front face], or null. */
export function adapterThread(p: any): [number, number, number, number] | null {
  const F = E_FRONTS[p.front || 'k'];
  if (!F?.thread) return null;
  const L = F.flange - 18;
  return [F.thread[0], F.thread[1], Math.min(E_THREAD_LEN, L - 1), E_LENS.lugTo + L];
}
/** The Pentax K lens to Sony E adapter: the E adapter with a K front. */
export const pk2e = (R: number, bore: number, gap: number, lipGap: number) =>
  eAdapter({ front: 'k', w: 2 * R, bore: 2 * bore, gap, fit: lipGap });

/** K-mount camera side, its face at z = top, opening up; the lens's lugs go in the gaps and turn under the lips. */
export function kBody(top: number, R: number, bore: number, gap: number, lipGap: number): S {
  const K = K_BODY;
  if (top < K.depth + 1)
    throw new Error(
      `The K-mount needs ${K.depth} mm of room behind its face, so make it at least ${K.depth + 1} mm thick.`,
    );
  if (R < 30) throw new Error('The K-mount face has to be at least 60 mm across (GOST 24692-81).');
  if (gap < 61 || gap > 100) throw new Error('Keep the lens lug gaps between 61 and 100°.');
  let s = cyl(R, top).cut(cyl(K.bore, K.depth + 0.01, [0, 0, top - K.depth]));
  for (let i = 0; i < 3; i++)
    s = s.fuse(
      sector(K.lip, K.bore + 0.05, i * 120 + gap / 2, 120 - gap, top - (K.lipBack - lipGap), top - K.lipFront),
    );
  return s.cut(cyl(Math.min(bore, K.lip), top + 2, [0, 0, -1]));
}

/** GoPro-style prongs: two (as on the camera) or three (as on a mount), on a base plate. Hole axis along Y. */
export function gopro(p: any): S {
  const G = GOPRO,
    three = p.style !== '2',
    g = atLeast(p.gap, 'Printing gap'),
    hg = atLeast(p.hole, 'Hole gap'),
    h = need(p.h, 'Height to the hole'),
    W = need(p.w, 'Base width'),
    T = need(p.t, 'Base thickness'),
    r = G.ring / 2;
  if (h < r) throw new Error(`Put the hole at least ${r} mm up, so the prongs clear the base.`);
  // prongs 3.0 thick; gaps 3.1, plus the printing gap, so real GoPro prongs fit
  const t = G.prong,
    gp = G.gap + g,
    n = three ? 3 : 2,
    span = n * t + (n - 1) * gp,
    D = Math.max(span, need(p.d, 'Base depth'));
  if (W < G.ring) throw new Error('Make the base at least 15 mm wide.');
  let s = replicad.makeBox([-W / 2, -D / 2, 0], [W / 2, D / 2, T]) as S;
  for (let i = 0; i < n; i++) {
    const y0 = -span / 2 + i * (t + gp),
      prong = (
        replicad
          .drawRectangle(G.ring, h)
          .translate(0, h / 2)
          .fuse(replicad.drawCircle(r).translate(0, h)) as any
      )
        .sketchOnPlane('XZ', -y0)
        .extrude(-t);
    s = s.fuse(prong);
  }
  s = s.cut(cyl(G.bolt / 2 + hg, span + 20, [0, -span / 2 - 10, h], [0, 1, 0]));
  if (three) {
    // a boss on one side with a pocket for the M5 nut that the thumb screw goes into
    const M = metric(G.bolt),
      f = M[1] + 2 * g,
      boss = cyl(f / 2 + 2, M[2] + 0.6, [0, span / 2 - 0.01, h], [0, 1, 0]);
    const pocket = replicad.drawPolysides(f / Math.sqrt(3), 6).sketchOnPlane('XZ', -(span / 2 + 0.6)) as any;
    s = s.fuse(boss).cut(pocket.extrude(-(M[2] + 1)).translate([0, 0, h]));
  }
  return s;
}
