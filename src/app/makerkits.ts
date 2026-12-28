// The maker library's kits: parts put together into the classic simple machines, each one placed and turned so
// it fits its neighbours (gears in mesh, pins through their holes). Plain data, so tests can check the fits.
import type { Quat, V3 } from '../shared/types';

export interface KitPart {
  type: string;
  params?: Record<string, any>;
  at: V3;
  /** Turns, in degrees: first about the part's own Z (spin), then about X, then about Z. */
  rx?: number;
  rz?: number;
  spin?: number;
}
export interface Kit {
  id: string;
  name: string;
  about: string;
  parts: KitPart[];
  /** A library section to show it in, instead of with the simple machines. */
  lib?: string;
}
const deg = Math.PI / 180;
const mul = (p: Quat, q: Quat): Quat => [
  p[3] * q[0] + p[0] * q[3] + p[1] * q[2] - p[2] * q[1],
  p[3] * q[1] - p[0] * q[2] + p[1] * q[3] + p[2] * q[0],
  p[3] * q[2] + p[0] * q[1] - p[1] * q[0] + p[2] * q[3],
  p[3] * q[3] - p[0] * q[0] - p[1] * q[1] - p[2] * q[2],
];
/** A turn about the part's own Z by c, then about X by a, then about Z by b (degrees), as the document's [x, y, z, w]. */
export function turn(a = 0, b = 0, c = 0): Quat {
  if (c) return mul(turn(a, b), [0, 0, Math.sin((c * deg) / 2), Math.cos((c * deg) / 2)]);
  const x: Quat = [Math.sin((a * deg) / 2), 0, 0, Math.cos((a * deg) / 2)],
    z: Quat = [0, 0, Math.sin((b * deg) / 2), Math.cos((b * deg) / 2)];
  // z * x
  return [
    z[3] * x[0] + z[0] * x[3] + z[1] * x[2] - z[2] * x[1],
    z[3] * x[1] - z[0] * x[2] + z[1] * x[3] + z[2] * x[0],
    z[3] * x[2] + z[0] * x[1] - z[1] * x[0] + z[2] * x[3],
    z[3] * x[3] - z[0] * x[0] - z[1] * x[1] - z[2] * x[2],
  ];
}
/**
 * Gears in a row along X: each one turned so its teeth fall into the last one's gaps.
 * For an outside mesh the next gear's turn is half a turn, plus half a tooth, less the last turn scaled by the
 * tooth ratio.
 */
function gearRow(teeth: number[], m: number, h: number, bore: number): KitPart[] {
  const out: KitPart[] = [];
  let x = 0,
    phi = 0;
  teeth.forEach((z, i) => {
    if (i) {
      const z0 = teeth[i - 1];
      x += (m * (z0 + z)) / 2;
      phi = Math.PI + Math.PI / z - (z0 / z) * phi;
    }
    out.push({ type: 'gear', params: { teeth: z, module: m, h, bore }, at: [x, 0, 3], rz: phi / deg });
  });
  const mid = x / 2;
  for (const p of out) p.at = [p.at[0] - mid, 0, 3];
  return [
    { type: 'box', params: { w: x + (m * (teeth[0] + teeth[teeth.length - 1])) / 2 + 12, d: 30, h: 3 }, at: [0, 0, 0] },
    ...out,
    ...out.map(p => ({ type: 'dowel', params: { w: bore - 0.2, h: h + 6, gap: 0 }, at: [p.at[0], 0, 0] as V3 })),
  ];
}
/**
 * A planetary gearbox: sun in the middle, n planets on a carrier, ring around them. The ring has zs + 2·zp teeth,
 * and the planets only space evenly when (sun + ring teeth) divides by n. A planet at angle α turns by
 * α + 180° + half a tooth + (zs/zp)·α so its gap meets the sun's tooth; the ring turns half a tooth so its tooth
 * meets the first planet's gap.
 */
export function planetary(zs: number, zp: number, n: number, m: number, h: number, bore: number): KitPart[] {
  const zr = zs + 2 * zp;
  if ((zs + zr) % n) throw new Error('These teeth do not space the planets evenly.');
  const a = (m * (zs + zp)) / 2,
    R = (m * zr) / 2 + 1.25 * m + 4,
    out: KitPart[] = [
      { type: 'cylinder', params: { w: 2 * R, d: 2 * R, h: 3 }, at: [0, 0, 0] },
      { type: 'ringgear', params: { teeth: zr, module: m, h, rim: 4, gap: 0.15 }, at: [0, 0, 3], rz: 180 / zr },
      { type: 'gear', params: { teeth: zs, module: m, h, bore }, at: [0, 0, 3] },
    ];
  for (let i = 0; i < n; i++) {
    const al = (i / n) * Math.PI * 2,
      at: V3 = [a * Math.cos(al), a * Math.sin(al), 3];
    out.push({
      type: 'gear',
      params: { teeth: zp, module: m, h, bore },
      at,
      rz: (al + Math.PI + Math.PI / zp + (zs / zp) * al) / deg,
    });
    out.push({ type: 'dowel', params: { w: bore - 0.2, h: h + 3.5, gap: 0 }, at: [at[0], at[1], 3] });
  }
  // the carrier: a ring over the planets' pins, open in the middle so the sun shows
  out.push({ type: 'tube', params: { w: 2 * (a + 5), wall: 10, h: 3 }, at: [0, 0, 3 + h + 0.5] });
  return out;
}
/**
 * A worm and its wheel at right angles. The wheel's tooth at its middle points at the worm; the worm is turned
 * about its own axis so a groove of its thread meets that tooth.
 */
export function wormDrive(m: number, dw: number, L: number, z: number, h: number): KitPart[] {
  const P = Math.PI * m,
    a = (dw + m * z) / 2,
    zc = h / 2 + dw / 2 + m + 1.5 - h / 2,
    // a helical wheel's teeth turn by face·tan(lead angle) / pitch radius from bottom to top
    twist = (h * Math.tan(Math.atan(m / dw))) / ((m * z) / 2),
    // on the worm, a groove's middle at angle θ is lead·θ/2π + P/2 along it; the side facing the wheel is θ = 180° - spin
    // and must be L/2 along
    spin = (Math.PI - (2 * Math.PI * (L / 2 - P / 2)) / P) / deg;
  return [
    {
      type: 'wormwheel',
      params: { teeth: z, module: m, h, wormw: dw, starts: 1, bore: 5 },
      at: [0, 0, zc - h / 2],
      rz: -twist / 2 / deg,
    },
    { type: 'dowel', params: { w: 4.8, h: zc + h / 2 + 4, gap: 0 }, at: [0, 0, 0] },
    { type: 'worm', params: { module: m, starts: 1, w: dw, h: L, bore: 5 }, at: [a, L / 2, zc], rx: 90, spin },
    { type: 'dowel', params: { w: 4.8, h: L + 16, gap: 0 }, at: [a, L / 2 + 8, zc], rx: 90 },
  ];
}
/** How far up a flat-ended follower of half-width w sits on a smooth cam: the cam's highest point under it. */
function camTop(r0: number, lift: number, w: number) {
  let top = 0;
  for (let i = 0; i <= 3600; i++) {
    const t = (i / 3600) * Math.PI * 2,
      r = r0 + (lift * (1 - Math.cos(t))) / 2;
    if (Math.abs(r * Math.cos(t)) <= w) top = Math.max(top, r * Math.sin(t));
  }
  return top;
}
export const KITS: Kit[] = [
  {
    id: 'lever',
    name: 'Lever',
    about: 'A bar that rocks on a fulcrum. Move the pin to another hole to trade force for distance.',
    parts: [
      { type: 'fulcrum', params: { w: 30, h: 24, d: 12, hole: 3.4 }, at: [0, 0, 0] },
      { type: 'linkbar', params: { w: 120, d: 10, t: 4, holes: 13, hole: 3.4 }, at: [0, -6.5, 20.8], rx: 90 },
      // pin: 16.5 mm grip through bar and fulcrum, 4.1 mm of tail for the cross hole, its head against the bar
      { type: 'clevispin', params: { w: 3, h: 16.5, head: 6, cross: 1.6 }, at: [0, 16.5 + 4.1 - 10.5, 20.8], rx: 90 },
    ],
  },
  {
    id: 'wheelaxle',
    name: 'Wheel and axle',
    about: 'Two wheels on an axle, held on by shaft collars. The start of every cart and car.',
    parts: [
      { type: 'wheel', params: { w: 50, h: 8, cord: 2.5, spokes: 6, bore: 5 }, at: [0, 40, 25], rx: 90 },
      { type: 'wheel', params: { w: 50, h: 8, cord: 2.5, spokes: 6, bore: 5 }, at: [0, -32, 25], rx: 90 },
      { type: 'cylinder', params: { w: 4.8, d: 4.8, h: 100 }, at: [0, 50, 25], rx: 90 },
      { type: 'collar', params: { bore: 5, w: 14, h: 6, m: 3, gap: 0.1 }, at: [0, 46, 25], rx: 90 },
      { type: 'collar', params: { bore: 5, w: 14, h: 6, m: 3, gap: 0.1 }, at: [0, -40, 25], rx: 90 },
    ],
  },
  {
    id: 'pulleystand',
    name: 'Pulley',
    about: 'A grooved wheel on a pin between two cheeks. Hang it up and a rope over it changes which way you pull.',
    parts: [
      { type: 'fulcrum', params: { w: 34, h: 44, d: 4, hole: 5.4 }, at: [0, 7, 0] },
      { type: 'fulcrum', params: { w: 34, h: 44, d: 4, hole: 5.4 }, at: [0, -7, 0] },
      {
        type: 'pulley',
        params: { w: 40, h: 8, cord: 4, groove: 'round', bore: 5.4, hub: 0 },
        at: [0, 4, 39.8],
        rx: 90,
      },
      { type: 'clevispin', params: { w: 5, h: 18, head: 9, cross: 1.6 }, at: [0, 18 + 4.1 - 9, 39.8], rx: 90 },
    ],
  },
  {
    id: 'ramp',
    name: 'Inclined plane',
    about: 'A ramp: a gentle slope lifts a load with less push, over a longer way.',
    parts: [
      { type: 'wedge', params: { w: 120, d: 40, h: 40 }, at: [0, 0, 0] },
      // a ball resting on the slope: its centre is its radius out from the surface, along the slope's normal
      {
        type: 'sphere',
        params: { w: 16, d: 16, h: 16 },
        at: [30 - 8 * Math.sin(Math.atan(1 / 3)), 0, 30 + 8 * Math.cos(Math.atan(1 / 3)) - 8],
      },
    ],
  },
  {
    id: 'wedge',
    name: 'Wedge',
    about:
      'Two inclined planes back to back. It turns a push on its back into a big push sideways: splitting, holding, lifting.',
    parts: [{ type: 'roof', params: { w: 24, d: 30, h: 60 }, at: [0, 0, 0] }],
  },
  {
    id: 'screwjack',
    name: 'Screw',
    about: 'An inclined plane wrapped round a rod. Turning the nut walks it along the thread with a lot of force.',
    parts: [
      { type: 'rod', params: { m: 10, h: 60, gap: 0.15, pitch: 0 }, at: [0, 0, 0] },
      { type: 'washer', params: { size: '10' }, at: [0, 0, 18] },
      { type: 'nut', params: { m: 10, h: 8, style: 'wing', gap: 0.2, pitch: 0 }, at: [0, 0, 20] },
    ],
  },
  {
    id: 'geartrain',
    name: 'Gear train',
    about: 'Three gears on pins in a base. The small ones turn twice for every turn of the big one in the middle.',
    parts: gearRow([12, 24, 12], 1.5, 6, 5),
  },
  {
    id: 'rackpinion',
    name: 'Rack and pinion',
    about: 'A gear rolling along a rack: turning becomes sliding. Steering, drawers, linear stages.',
    parts: [
      { type: 'rack', params: { teeth: 15, module: 1.5, h: 6, base: 4 }, at: [0, 0, 0] },
      // pinion on the rack's pitch line, a gap facing down so a rack tooth sits in it
      { type: 'gear', params: { teeth: 12, module: 1.5, h: 6, bore: 5 }, at: [0, 9, 0], rz: -90 + 180 / 12 },
    ],
  },
  {
    id: 'camfollower',
    name: 'Cam and follower',
    about: 'The cam turns; the follower riding on it slides up and down through its bushing.',
    parts: [
      { type: 'cam', params: { base: 24, lift: 10, h: 6, style: 'smooth', bore: 5 }, at: [0, 0, 0] },
      // the follower rests on the highest point of the cam under its 6 mm end
      { type: 'dowel', params: { w: 6, h: 40, gap: 0 }, at: [0, camTop(12, 10, 3) + 0.05, 3], rx: -90 },
      {
        type: 'bushing',
        params: { bore: 6, w: 12, h: 10, flange: 2, gap: 0.15 },
        at: [0, camTop(12, 10, 3) + 13, 3],
        rx: -90,
      },
    ],
  },
  {
    id: 'ratchetpawl',
    name: 'Ratchet and pawl',
    about: 'The pawl drops into the teeth: the wheel turns one way and locks the other.',
    parts: [
      { type: 'ratchet', params: { teeth: 16, w: 36, depth: 3, h: 6, bore: 5 }, at: [0, 0, 0] },
      { type: 'pawl', params: { w: 22, t: 6, h: 6, hole: 3.4, depth: 3 }, at: [-11, 21, 0] },
    ],
  },
  {
    id: 'motorpulley',
    name: 'Belt drive start',
    about: 'A NEMA 17 plate with a GT2 pulley over its shaft hole: the start of a belt-driven axis.',
    parts: [
      { type: 'nemamount', params: { size: '17', t: 5, slot: 4, gap: 0.3, style: 'plate' }, at: [0, 0, 0] },
      { type: 'gt2pulley', params: { teeth: 20, belt: 6, bore: 5, hub: 7, m: 3, gap: 0.1 }, at: [0, 0, 7] },
    ],
  },
  {
    id: 'planetary',
    name: 'Planetary gearbox',
    about: 'A sun, three planets on a carrier and a ring gear: a 5 to 1 slow-down in a small round case.',
    parts: planetary(12, 18, 3, 1.5, 8, 5),
  },
  {
    id: 'wormdrive',
    name: 'Worm drive',
    about:
      'A worm turning a 30 tooth wheel: 30 turns of the worm for one of the wheel, and the wheel can’t turn it back.',
    parts: wormDrive(1.5, 16, 24, 30, 8),
  },
  {
    id: 'bevelpair',
    name: 'Bevel gears',
    about: 'Two bevel gears turning a drive through a right angle, as in a hand drill.',
    parts: [
      { type: 'bevelgear', params: { teeth: 20, mate: 20, module: 1.5, h: 5, bore: 5 }, at: [0, 0, 0] },
      { type: 'dowel', params: { w: 4.8, h: 12, gap: 0 }, at: [0, 0, 0] },
      // the second gear's tip shares the first one's, 15 mm up; turned half a tooth so a gap meets the first one's tooth
      {
        type: 'bevelgear',
        params: { teeth: 20, mate: 20, module: 1.5, h: 5, bore: 5 },
        at: [0, -15, 15],
        rx: -90,
        spin: 9,
      },
      { type: 'dowel', params: { w: 4.8, h: 12, gap: 0 }, at: [0, -25, 15], rx: -90 },
    ],
  },
  {
    id: 'geneva',
    name: 'Geneva drive',
    about:
      'Each turn of the drive steps the star wheel round by a quarter, then locks it still. Film projectors, indexing tables.',
    parts: [
      { type: 'box', params: { w: 110, d: 70, h: 3 }, at: [0, 0, 0] },
      { type: 'geneva', params: { style: 'drive', slots: 4, w: 40, pin: 4, h: 5, gap: 0.3, bore: 5 }, at: [-20, 0, 3] },
      { type: 'geneva', params: { style: 'wheel', slots: 4, w: 40, pin: 4, h: 5, gap: 0.3, bore: 5 }, at: [20, 0, 8] },
      { type: 'dowel', params: { w: 4.8, h: 17, gap: 0 }, at: [-20, 0, 3] },
      { type: 'dowel', params: { w: 4.8, h: 12, gap: 0 }, at: [20, 0, 3] },
    ],
  },
  {
    id: 'railaxis',
    name: 'MGN12 linear rail',
    about: 'An MGN12 rail with its H block and a plate bolted on: the smooth axis of printers and small CNC machines.',
    lib: 'Linear motion',
    parts: [
      { type: 'mgn12', params: { style: 'rail', h: 200 }, at: [0, 0, 0] },
      { type: 'mgn12', params: { style: 'block' }, at: [0, 0, 3] },
      { type: 'mgn12', params: { style: 'plate', w: 40, d: 50, t: 5 }, at: [0, 0, 13] },
    ],
  },
  {
    id: 'rodslide',
    name: 'Rod and bearing slide',
    about: 'An 8 mm rod held by two clamps, with an LM8UU bearing in a holder riding on it.',
    lib: 'Linear motion',
    parts: [
      { type: 'cylinder', params: { w: 8, d: 8, h: 160 }, at: [0, -80, 15], rx: -90 },
      { type: 'rodclamp', params: { bore: 8, gap: 0.1, w: 12, t: 4, h: 15, base: 42, m: 3, cm: 3 }, at: [0, -70, 0] },
      { type: 'rodclamp', params: { bore: 8, gap: 0.1, w: 12, t: 4, h: 15, base: 42, m: 3, cm: 3 }, at: [0, 70, 0] },
      // the bearing (a stand-in tube, 8 × 15 × 24 mm) and its holder hanging upside down from a carriage
      { type: 'bushing', params: { bore: 8, w: 15, h: 24, flange: 0, gap: 0 }, at: [0, -12, 15], rx: -90 },
      {
        type: 'lmholder',
        params: { bearing: 'lm8uu', gap: 0.1, t: 3, h: 13, base: 48, m: 3, cm: 3 },
        at: [0, 0, 28],
        rx: 180,
      },
    ],
  },
  {
    id: 'vslotcorner',
    name: 'V-slot frame corner',
    about: 'A post and a beam of 2020 V-slot squared up by a corner bracket keyed into both slots.',
    lib: 'Extrusion',
    parts: [
      { type: 'vslot', params: { size: '2020', h: 100, bore: 4.6 }, at: [0, 0, 0] },
      { type: 'vslot', params: { size: '2020', h: 100, bore: 4.6 }, at: [0, 10, 10], rx: -90 },
      { type: 'extbracket', params: { w: 20, t: 4, holes: 1, m: 5, key: 'yes' }, at: [0, 20, 18.4], rz: 90 },
    ],
  },
  {
    id: 'tripodplate',
    name: 'Tripod mount plate',
    about: 'A square plate with a real 1/4-20 thread, the screw on every tripod and camera (ISO 1222).',
    lib: 'Camera mounts',
    parts: [
      {
        type: 'nut',
        params: { m: 6.35, unc: '1/4-20', style: 'plate', flats: 40, h: 8, gap: 0.2, pitch: 0 },
        at: [0, 0, 0],
      },
    ],
  },
  {
    id: 'm42ring',
    name: 'M42 lens thread ring',
    about: 'A ring with the M42 × 1 screw thread of Pentax and Praktica lenses, for adapters and extension tubes.',
    lib: 'Camera mounts',
    parts: [
      {
        type: 'nut',
        params: { m: 42, unc: 'metric', style: 'ring', flats: 50, h: 6, gap: 0.15, pitch: 1 },
        at: [0, 0, 0],
      },
    ],
  },
  {
    id: 't2ring',
    name: 'T-mount ring',
    about: 'A ring with the T-mount’s M42 × 0.75 thread, for telescopes and T-adapters.',
    lib: 'Camera mounts',
    parts: [
      {
        type: 'nut',
        params: { m: 42, unc: 'metric', style: 'ring', flats: 50, h: 6, gap: 0.1, pitch: 0.75 },
        at: [0, 0, 0],
      },
    ],
  },
];
