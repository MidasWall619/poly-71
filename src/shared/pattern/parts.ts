// Fursuit patterns drawn straight from a few measurements: handpaws, a tail, ears and sock feetpaws. Each is a set of
// flat pieces (sewing line, allowance, notches, seam letters, fur direction) laid out like a pattern from a 3D part,
// so they print, save and cut the same way. The bodysuit and head come from the body form instead (bodyform.ts).
//
// Every size here is either one of the person's measurements or a style setting they can see and change (how puffy,
// how long the cuff). Nothing is guessed from a "typical" body.

import { loopArea, offsetLoop, pack, untangle, type PatternOptions, type Piece, type Sheet } from './layout';

type V2 = [number, number];

export interface PartField {
  key: string;
  name: string;
  /** How to measure it, or what the setting does. */
  how: string;
  /** A style setting has a starting value; a measurement starts empty. */
  start?: number;
  unit: 'mm' | '%' | 'count';
}
export interface PartDef {
  id: string;
  name: string;
  /** One line on what it makes. */
  what: string;
  fields: PartField[];
  make: (v: Record<string, number>) => PieceDraft[];
  /** Checks that the numbers make a shape at all; a sentence saying what's wrong, or ''. */
  problem?: (v: Record<string, number>) => string;
}
/** A piece before the allowance and layout: its sewing line (clockwise or not), how many to cut, and marks. */
export interface PieceDraft {
  name: string;
  cut: 1 | 2;
  sew: V2[];
  /** Notch positions on the sewing line, with the outward direction there. */
  notches?: { at: V2; out: V2 }[];
  labels?: { at: V2; text: string }[];
  /** Fur direction, a to b. Down the piece if left out. */
  arrow?: { a: V2; b: V2 };
}

// ---------- small geometry ----------
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Points round an arc, centre c, radius r, from angle a0 to a1 (radians). */
function arc(c: V2, r: number, a0: number, a1: number, n = 12): V2[] {
  const out: V2[] = [];
  for (let i = 0; i <= n; i++) {
    const a = lerp(a0, a1, i / n);
    out.push([c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]);
  }
  return out;
}
const len = (l: V2[], closed = false) => {
  let s = 0;
  for (let i = 0; i < l.length - (closed ? 0 : 1); i++) {
    const a = l[i],
      b = l[(i + 1) % l.length];
    s += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  return s;
};
/** Notches every `every` mm along an open run of the sewing line, pointing away from `inside`. */
function notchesAlong(run: V2[], every: number, inside: V2): { at: V2; out: V2 }[] {
  const out: { at: V2; out: V2 }[] = [],
    total = len(run);
  if (every <= 0 || total < every * 0.75) return out;
  let next = every,
    s = 0;
  for (let i = 0; i + 1 < run.length; i++) {
    const a = run[i],
      b = run[i + 1],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    while (next <= s + l && next < total - every * 0.25) {
      const t = (next - s) / l,
        p: V2 = [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
      let n: V2 = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
      if (n[0] * (inside[0] - p[0]) + n[1] * (inside[1] - p[1]) > 0) n = [-n[0], -n[1]];
      out.push({ at: p, out: n });
      next += every;
    }
    s += l;
  }
  return out;
}
const centroid = (l: V2[]): V2 => [
  l.reduce((a, p) => a + p[0], 0) / l.length,
  l.reduce((a, p) => a + p[1], 0) / l.length,
];

// ---------- the parts ----------

/** Puffy four-finger handpaws: a back (fur) and a palm (minky or fleece), each cut as a pair. */
const handpaws: PartDef = {
  id: 'handpaws',
  name: 'Handpaws, four fingers',
  what: 'Puffy toony handpaws: a fur back and a soft palm, your thumb in the first finger.',
  fields: [
    {
      key: 'hand',
      name: 'Hand length',
      how: 'From the crease at your wrist to the tip of your middle finger.',
      unit: 'mm',
    },
    { key: 'finger', name: 'Middle finger', how: 'From the crease where it meets your palm to its tip.', unit: 'mm' },
    {
      key: 'round',
      name: 'Round the knuckles',
      how: 'Round your hand at the knuckles, thumb tucked against it.',
      unit: 'mm',
    },
    { key: 'wrist', name: 'Wrist', how: 'Round your wrist, where a watch sits.', unit: 'mm' },
    { key: 'cuff', name: 'Cuff', how: 'How far up the arm the paw goes past the wrist crease.', start: 60, unit: 'mm' },
    {
      key: 'puff',
      name: 'Puffiness',
      how: 'Room added round the hand and fingers. 0 is a snug glove.',
      start: 25,
      unit: '%',
    },
  ],
  problem: v =>
    v.finger >= v.hand
      ? 'The middle finger has to be shorter than the whole hand.'
      : v.wrist > v.round * 1.2
        ? 'The wrist measurement looks bigger than round the knuckles: check both.'
        : '',
  make: v => {
    const puff = v.puff / 100,
      W = (v.round / 2) * (1 + puff) + 6, // the flat width at the knuckles; 6 mm for the fabric's own thickness
      Ww = Math.max(v.wrist / 2 + 6, W * 0.75), // the cuff must slide over the hand
      yF = v.cuff + (v.hand - v.finger), // where the fingers part
      gp = 6, // between the fingers: sew round each, then cut between them
      fw = (W - 3 * gp) / 4,
      r = fw / 2,
      // toony: the middle two fingers longest, the outer two shorter
      fl = [0.78, 1, 0.95, 0.72].map(k => v.finger * k * (1 + puff * 0.5)),
      x0 = -W / 2,
      out: V2[] = [[-Ww / 2, 0]];
    // down the outer side to the knuckles, widening from the wrist
    out.push([-Ww / 2, v.cuff * 0.6], [x0, yF - (v.hand - v.finger) * 0.3], [x0, yF]);
    for (let i = 0; i < 4; i++) {
      const xl = x0 + i * (fw + gp),
        tip = yF + fl[i] - r;
      out.push([xl, tip], ...arc([xl + r, tip], r, Math.PI, 0, 10).slice(1, -1), [xl + fw, tip]);
      if (i < 3)
        out.push([xl + fw, yF], ...arc([xl + fw + gp / 2, yF], gp / 2, Math.PI, 2 * Math.PI, 6).slice(1, -1), [
          xl + fw + gp,
          yF,
        ]);
    }
    out.push([-x0, yF - (v.hand - v.finger) * 0.3], [Ww / 2, v.cuff * 0.6], [Ww / 2, 0]);
    const side = out.slice(0, 4);
    return [
      {
        name: 'Back of paw (fur)',
        cut: 2,
        sew: out,
        notches: notchesAlong(side, 50, [0, yF]),
        labels: [{ at: [0, yF - 10], text: 'cut between the fingers after sewing' }],
      },
      {
        name: 'Palm (minky or fleece)',
        cut: 2,
        sew: out.map(p => [p[0], p[1]] as V2),
        notches: notchesAlong(side, 50, [0, yF]),
      },
    ];
  },
};

/** A tail in 2 or 4 lengthwise panels, fullest part where you choose, closing to a rounded tip. */
const tail: PartDef = {
  id: 'tail',
  name: 'Tail',
  what: 'A stuffed tail in panels sewn lengthwise: 2 for one colour, 4 to have a different underside.',
  fields: [
    { key: 'length', name: 'Length', how: 'From where it joins the body to the tip.', unit: 'mm' },
    {
      key: 'base',
      name: 'Round at the base',
      how: 'Round the tail where it joins: as big as the base plate or belt loop it fits.',
      unit: 'mm',
    },
    { key: 'widest', name: 'Round at its widest', how: 'Round the fullest part.', unit: 'mm' },
    { key: 'at', name: 'Widest part', how: 'How far along the tail the fullest part is.', start: 40, unit: '%' },
    { key: 'panels', name: 'Panels', how: '2 or 4.', start: 4, unit: 'count' },
  ],
  problem: v =>
    v.panels !== 2 && v.panels !== 4
      ? 'Panels has to be 2 or 4.'
      : v.at <= 5 || v.at >= 95
        ? 'The widest part has to be between 5% and 95% of the way along.'
        : '',
  make: v => {
    const n = v.panels,
      L = v.length,
      zw = (v.at / 100) * L,
      round = (z: number) => {
        if (z <= zw) return lerp(v.base, v.widest, Math.sin(((z / zw) * Math.PI) / 2));
        // from the widest down to a rounded tip: a quarter-ellipse in the radius
        const t = (z - zw) / (L - zw);
        return v.widest * Math.sqrt(Math.max(0, 1 - t * t));
      },
      steps = 60,
      right: V2[] = [];
    for (let i = 0; i <= steps; i++) {
      const z = (L * i) / steps;
      right.push([round(z) / (2 * n), z]);
    }
    const left = right.map(([x, z]) => [-x, z] as V2).reverse(),
      sew: V2[] = [...right, ...left.slice(1)];
    const notches = [...notchesAlong(right, 60, [0, L / 2]), ...notchesAlong(left, 60, [0, L / 2])];
    const pieces: PieceDraft[] = [];
    if (n === 2) pieces.push({ name: 'Tail side', cut: 2, sew, notches, labels: [{ at: [0, 12], text: 'A' }] });
    else
      pieces.push(
        { name: 'Tail top (fur)', cut: 2, sew, notches, labels: [{ at: [0, 12], text: 'top' }] },
        {
          name: 'Tail underside',
          cut: 2,
          sew: sew.map(p => [p[0], p[1]] as V2),
          notches,
          labels: [{ at: [0, 12], text: 'under' }],
        },
      );
    return pieces;
  },
};

/** Ears: a fur back cut a little fuller than the front, so the ear cups. */
const ears: PartDef = {
  id: 'ears',
  name: 'Ears',
  what: 'Pointed or rounded ears: a fur back cut fuller than the inner front, so each ear cups forward.',
  fields: [
    { key: 'height', name: 'Height', how: 'From the base to the tip, as you want them.', unit: 'mm' },
    { key: 'base', name: 'Width at the base', how: 'Straight across the base.', unit: 'mm' },
    { key: 'round', name: 'Roundness', how: '0 is a sharp point (fox), 100 a round ear (bear).', start: 30, unit: '%' },
    { key: 'cup', name: 'Cup', how: 'How much fuller the back is than the front.', start: 12, unit: '%' },
  ],
  make: v => {
    // half a superellipse from one base corner over the tip to the other: the power sets how pointed the tip is
    // (2 meets at a point with straight-ish sides, 1 is a round top)
    const shape = (w: number, h: number): V2[] => {
      const m = 2 - v.round / 100,
        out: V2[] = [];
      for (let i = 0; i <= 40; i++) {
        const t = (i / 40) * Math.PI,
          c = Math.cos(t);
        out.push([(w / 2) * Math.sign(c) * Math.pow(Math.abs(c), m), h - h * Math.sin(t)]);
      }
      return out;
    };
    const c = 1 + v.cup / 100;
    return [
      { name: 'Ear front (inner)', cut: 2, sew: shape(v.base, v.height) },
      { name: 'Ear back (fur)', cut: 2, sew: shape(v.base * c, v.height * (1 + (c - 1) * 0.4)) },
    ];
  },
};

/** Sock feetpaws: a sole and two sides sewn down the toe and up the heel, worn over a shoe or on their own. */
const feetpaws: PartDef = {
  id: 'feetpaws',
  name: 'Feetpaws, sock style',
  what: 'Soft sock paws to wear over a flat shoe or slipper: a sole and two sides for each foot.',
  fields: [
    { key: 'length', name: 'Foot length', how: 'Heel to longest toe, standing, or the shoe it goes over.', unit: 'mm' },
    { key: 'width', name: 'Foot width', how: 'Across the widest part, standing, or the shoe.', unit: 'mm' },
    { key: 'ankle', name: 'Round the ankle', how: 'Round your ankle above the bone.', unit: 'mm' },
    {
      key: 'height',
      name: 'Height at the heel',
      how: 'Floor to where the top should come up the back of the leg.',
      start: 120,
      unit: 'mm',
    },
    { key: 'toe', name: 'Height at the toe', how: 'Floor to the top of the toes, or the shoe.', unit: 'mm' },
    { key: 'puff', name: 'Puffiness', how: 'Room added all round. 0 is snug.', start: 15, unit: '%' },
  ],
  problem: v => (v.toe >= v.height ? 'The toe height has to be lower than the height at the heel.' : ''),
  make: v => {
    const p = 1 + v.puff / 100,
      a = (v.length * p) / 2 + 6,
      b = (v.width * p) / 2 + 6,
      sole: V2[] = [];
    // a rounded sole, a little narrower at the heel
    for (let i = 0; i < 48; i++) {
      const t = (i / 48) * 2 * Math.PI,
        c = Math.cos(t),
        s = Math.sin(t),
        k = c < 0 ? 0.82 : 1; // heel end
      sole.push([Math.sign(c) * Math.pow(Math.abs(c), 0.8) * a, Math.sign(s) * Math.pow(Math.abs(s), 0.8) * b * k]);
    }
    const half = len(sole, true) / 2,
      top = (v.ankle * 1.08) / 2 + 6, // the opening: ankle plus room to get the heel through
      H = v.height,
      T = v.toe * p + 6,
      steps = 16,
      side: V2[] = [
        [0, 0],
        [half, 0],
        [half, -H],
        [half - top, -H],
      ];
    // the instep: from the front of the opening down to the toe, a smooth curve
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      side.push([lerp(half - top, 0, t), -lerp(H, T, Math.pow(t, 0.6))]);
    }
    side.push([0, -T]);
    return [
      {
        name: 'Sole (non-slip fabric)',
        cut: 2,
        sew: sole,
        labels: [
          { at: [a - 14, 0], text: 'toe' },
          { at: [-a + 16, 0], text: 'heel' },
        ],
        arrow: { a: [-a * 0.3, 0], b: [a * 0.3, 0] },
      },
      {
        name: 'Side (fur)',
        cut: 2,
        sew: side,
        notches: notchesAlong(
          [
            [0, 0],
            [half, 0],
          ],
          50,
          [half / 2, -T / 2],
        ),
        labels: [
          { at: [10, -8], text: 'toe' },
          { at: [half - 12, -8], text: 'heel' },
        ],
      },
    ];
  },
};

export const PARTS: PartDef[] = [handpaws, tail, ears, feetpaws];

/** What's missing or wrong in the numbers, or ''. */
export function partProblem(def: PartDef, v: Record<string, number>): string {
  for (const f of def.fields) {
    const x = v[f.key];
    if (!Number.isFinite(x)) return `${f.name} is missing.`;
    if (f.unit === 'mm' && x <= 0) return `${f.name} has to be more than 0.`;
    if (f.unit === '%' && (x < 0 || x > 100)) return `${f.name} has to be between 0 and 100%.`;
  }
  return def.problem?.(v) ?? '';
}

/** The drafts made into finished pieces (allowance, marks) and laid out across the fabric. */
export function partSheet(drafts: PieceDraft[], o: PatternOptions): Sheet {
  const pieces: Piece[] = drafts.map(d => {
    let sew = d.sew;
    if (loopArea(sew) < 0) sew = [...sew].reverse();
    const cut = o.allowance > 0 ? untangle(offsetLoop(sew, o.allowance)) : sew,
      ys = sew.map(q => q[1]),
      c = centroid(sew),
      h = Math.max(...ys) - Math.min(...ys);
    return {
      name: d.name,
      cut: d.cut,
      sew: [sew],
      cutLine: [cut],
      notches: d.notches ?? [],
      labels: d.labels ?? [],
      arrow: d.arrow ?? { a: [c[0], c[1] - h * 0.25], b: [c[0], c[1] + h * 0.25] },
      stretch: 0,
      area: Math.abs(loopArea(sew)),
      panels: [],
      mesh: { p: [], tri: [], s: [] },
    };
  });
  return { ...pack(pieces, o.fabric), mismatch: [] };
}

/** Seam lengths that have to match, for the check shown under the pattern: [what, mm, mm]. */
export function partChecks(id: string, drafts: PieceDraft[]): [string, number, number][] {
  if (id === 'feetpaws') {
    const sole = drafts[0].sew,
      side = drafts[1].sew;
    return [['Sole edge against the two sides', len(sole, true), 2 * len(side.slice(0, 2))]];
  }
  if (id === 'handpaws')
    return [['Back of paw against palm, all round', len(drafts[0].sew, true), len(drafts[1].sew, true)]];
  return [];
}
