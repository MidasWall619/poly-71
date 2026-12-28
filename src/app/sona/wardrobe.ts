// Clothes and accessories. Each item draws itself onto the body's measurements, in whichever layers it
// needs: behind the body, on the right leg (mirrored for the left), on the torso, on each arm's upper and
// lower part, in the hand, or on the head. One item per slot, as in the old avatar sites: a hat, glasses,
// earrings, something at the neck, a top, a jacket, a bottom, socks, shoes, gloves, something on the back,
// something held and a badge.
import type { Look, Print, Slot } from './model';
import { ink, light, mix, shade } from './colour';
import { type Body, cutSide, foot, legPath, torsoPath } from './body';
import { E, EF, F, L, PL, cont, mirror, n, sym, through, thick } from './geo';

/** What an item draws with. f1 is its main fill: its first colour, or its print. */
export interface Ctx {
  B: Body;
  l: Look;
  k: string;
  f1: string;
  c1: string;
  c2: string;
  line: string;
  name: string;
}
export interface Item {
  id: string;
  slot: Slot;
  name: string;
  c1: string;
  c2: string;
  /** The print it comes in; prints can be changed only on items that take them. */
  print?: Print;
  prints?: boolean;
  behind?: (x: Ctx) => string;
  leg?: (x: Ctx) => string;
  torso?: (x: Ctx) => string;
  upper?: (x: Ctx) => string;
  fore?: (x: Ctx) => string;
  hand?: (x: Ctx) => string;
  held?: (x: Ctx) => string;
  /** Head-frame layers: behind the head, under the ears, over everything, on the face. */
  hatBack?: (x: Ctx) => string;
  hatLow?: (x: Ctx) => string;
  hatHigh?: (x: Ctx) => string;
  face?: (x: Ctx) => string;
  jewel?: (x: Ctx, rx: number, ry: number) => string;
  /** Bottoms drawn over the top, like overalls. */
  over?: boolean;
}

const W = 2;

/** The slots in the order the studio lists them, with their words. */
export const SLOTS: { slot: Slot; name: string }[] = [
  { slot: 'top', name: 'Tops' },
  { slot: 'outer', name: 'Jackets' },
  { slot: 'bottom', name: 'Bottoms' },
  { slot: 'legs', name: 'Socks' },
  { slot: 'feet', name: 'Shoes' },
  { slot: 'hat', name: 'Hats' },
  { slot: 'face', name: 'Glasses' },
  { slot: 'jewel', name: 'Earrings' },
  { slot: 'neck', name: 'Neck' },
  { slot: 'hands', name: 'Wrists' },
  { slot: 'back', name: 'On the back' },
  { slot: 'held', name: 'In paw' },
  { slot: 'badge', name: 'Badges' },
];

/** Prints, with their words. */
export const PRINTS: { print: Print; name: string }[] = [
  { print: 'plain', name: 'Plain' },
  { print: 'stripes', name: 'Stripes' },
  { print: 'dots', name: 'Dots' },
  { print: 'plaid', name: 'Plaid' },
  { print: 'paws', name: 'Paw prints' },
  { print: 'stars', name: 'Stars' },
  { print: 'hearts', name: 'Hearts' },
  { print: 'camo', name: 'Camo' },
];

/** The SVG pattern for a print. */
export function printDef(id: string, p: Print, c1: string, c2: string): string {
  const bg = `<rect width="16" height="16" fill="${c1}"/>`;
  const art: Record<Exclude<Print, 'plain'>, string> = {
    stripes: `<rect width="16" height="8" fill="${c1}"/><rect y="8" width="16" height="8" fill="${c2}"/>`,
    dots: `${bg}<circle cx="4" cy="4" r="2.4" fill="${c2}"/><circle cx="12" cy="12" r="2.4" fill="${c2}"/>`,
    plaid: `${bg}<rect x="5" width="6" height="16" fill="${c2}" opacity=".45"/><rect y="5" width="16" height="6" fill="${c2}" opacity=".45"/><path d="M8 0v16M0 8h16" stroke="${ink(c1)}" stroke-width=".8" opacity=".6"/>`,
    paws: `${bg}<g fill="${c2}"><ellipse cx="8" cy="10" rx="3" ry="2.4"/><circle cx="4.6" cy="6.4" r="1.2"/><circle cx="7" cy="5" r="1.2"/><circle cx="9.6" cy="5" r="1.2"/><circle cx="11.8" cy="6.6" r="1.2"/></g>`,
    stars: `${bg}<path d="M8 2.6l1.5 3.4 3.7.3-2.8 2.4.9 3.6L8 10.4l-3.3 1.9.9-3.6-2.8-2.4 3.7-.3z" fill="${c2}"/>`,
    hearts: `${bg}<path d="M8 12.4C3 9 3.4 5 6 5c1 0 1.6.6 2 1.4.4-.8 1-1.4 2-1.4 2.6 0 3 4-2 7.4z" fill="${c2}"/>`,
    camo: `${bg}<path d="M0 3c3-2 6 1 8 0s4-3 6 0-2 5-5 4-5 2-7 0-4-2-2-4zM6 11c2-1 5 0 6 2s-2 3-4 2-4-2-2-4z" fill="${c2}"/><path d="M11 0c2 1 4 3 5 2v4c-2 0-4-1-5-3zM0 12c1 1 3 1 3 3s-2 1-3 1z" fill="${mix(c1, c2, 0.5)}"/>`,
  };
  return p === 'plain' ? '' : `<pattern id="${id}" width="16" height="16" patternUnits="userSpaceOnUse">${art[p]}</pattern>`;
}

// ---------- shared shapes ----------
const sleeveShort = (x: Ctx, len = 26) => {
  const a = x.B.aw;
  return PL(`M${-a - 3} -1C${-a - 3} ${n(-a * 1.45)} ${a + 3} ${n(-a * 1.45)} ${a + 3} -1L${a + 5} ${len}L${-a - 5} ${len}Z`, x.f1, x.line, W);
};
const sleeveUpper = (x: Ctx, g = 2.5) => {
  const a = x.B.aw;
  return PL(`M${n(-a - g)} -1C${n(-a - g)} ${n(-a * 1.45)} ${n(a + g)} ${n(-a * 1.45)} ${n(a + g)} -1L${n(a + g)} ${x.B.U + 3}L${n(-a - g)} ${x.B.U + 3}Z`, x.f1, x.line, W);
};
const sleeveFore = (x: Ctx, g = 2.5, cuff = '') => {
  const a = x.B.aw,
    F2 = x.B.Fa;
  return (
    F(`M${n(-a - g)} -6L${n(a + g)} -6L${n(a * 0.9 + g)} ${F2 - 2}L${n(-a * 0.9 - g)} ${F2 - 2}Z`, x.f1) +
    L(`M${n(-a - g)} -6L${n(-a * 0.9 - g)} ${F2 - 2}L${n(a * 0.9 + g)} ${F2 - 2}L${n(a + g)} -6`, x.line, W) +
    (cuff ? PL(`M${n(-a * 0.9 - g - 1)} ${F2 - 9}H${n(a * 0.9 + g + 1)}V${F2}H${n(-a * 0.9 - g - 1)}Z`, cuff, ink(cuff), W) : '')
  );
};
/** A sleeveless top: neckline depth, strap width from the middle, armhole bottom, hem height. */
function bodice(B: Body, g: number, neck: number, strap: number, arm: number, to: number): string {
  const { cx, sh } = B,
    side = cutSide(B, g, to).filter(p => p[1] > arm + 2),
    first: [number, number] = [B.side[0][0] + g - 6, arm];
  return sym(
    [cx, sh - 8 + neck],
    [
      [cx + strap - 7, sh - 8 - g],
      [cx + strap, sh - 8 - g],
      [cx + strap + 4, sh + 10, first[0] - 4, arm - 6, first[0], arm],
      ...through([first, ...side]),
      [cx, to],
    ],
    cx,
  );
}
/** An open jacket's right panel, from the collar down to `to`. */
function panel(B: Body, g: number, to: number, gap: number): string {
  const { cx, sh } = B,
    side = cutSide(B, g, Math.min(to, B.cr + 2));
  const lower = to > B.cr + 2 ? `L${n(B.side[B.side.length - 1][0] + g + 6)} ${to}` : '';
  return `M${cx + B.nk + 2} ${sh - 8 - g}C${cx + B.sw - 6 + g} ${sh - 8 - g} ${cx + B.sw + g} ${sh - 2} ${cx + B.sw + g} ${sh + 10}${cont(side)}${lower}L${cx + gap + 2} ${to}L${cx + gap} ${B.ch}Q${cx + gap - 2} ${sh + 6} ${cx + B.nk} ${sh - 2}Z`;
}
/** Pants seat: from the waist band down to the crotch. */
function seat(B: Body, g: number, top: number): string {
  const { cx, cr } = B,
    side = cutSide(B, g, cr + 2).filter(p => p[1] > top + 2),
    first: [number, number] = [cutSide(B, g, top).slice(-1)[0][0], top];
  return sym([cx, top], [[first[0], top], ...through([first, ...side]), [cx + B.hw * 0.5 + g, cr + 10, cx + 6, cr + 8, cx, cr + 8]], cx);
}
const both = (s: string, B: Body) => s + mirror(s, B.cx);

// ---------- the catalogue ----------
export const ITEMS: Item[] = [
  // ---------- tops ----------
  {
    id: 'tee',
    slot: 'top',
    name: 'T-shirt',
    c1: '#f4f1ec',
    c2: '#e5483d',
    prints: true,
    torso: x => PL(torsoPath(x.B, 2.5, x.B.hip + 8, 7, 2), x.f1, x.line, W) + L(`M${x.B.cx - x.B.nk - 7} ${x.B.sh - 10}Q${x.B.cx} ${x.B.sh + 2} ${x.B.cx + x.B.nk + 7} ${x.B.sh - 10}`, x.c2, 2.6),
    upper: x => sleeveShort(x) + L(`M${-x.B.aw - 5} 23h${x.B.aw * 2 + 10}`, x.c2, 2.2),
  },
  {
    id: 'bandtee',
    slot: 'top',
    name: 'Band tee',
    c1: '#1f1c22',
    c2: '#f2c12e',
    torso: x =>
      PL(torsoPath(x.B, 2.5, x.B.hip + 8, 7, 2), x.f1, x.line, W) +
      `<g transform="translate(${x.B.cx} ${x.B.ch + 18})">${F('M0-16l4.6 9.4 10.4 1.5-7.5 7.3 1.8 10.3L0 7.6l-9.3 4.9 1.8-10.3-7.5-7.3 10.4-1.5z', x.c2)}<text y="26" text-anchor="middle" font-size="8.5" font-weight="700" font-family="Fredoka, system-ui, sans-serif" fill="${x.c2}">AWOO</text></g>`,
    upper: x => sleeveShort(x),
  },
  {
    id: 'tank',
    slot: 'top',
    name: 'Tank top',
    c1: '#2bb7c4',
    c2: '#ffffff',
    prints: true,
    torso: x => PL(bodice(x.B, 2, 16, x.B.nk + 6, x.B.sh + 26, x.B.hip + 6), x.f1, x.line, W),
  },
  {
    id: 'longtee',
    slot: 'top',
    name: 'Long sleeves',
    c1: '#7a55c7',
    c2: '#f4f1ec',
    prints: true,
    torso: x => PL(torsoPath(x.B, 2.5, x.B.hip + 8, 7, 2), x.f1, x.line, W),
    upper: x => sleeveUpper(x),
    fore: x => sleeveFore(x),
  },
  {
    id: 'hoodie',
    slot: 'top',
    name: 'Hoodie',
    c1: '#3a8fd9',
    c2: '#f4f1ec',
    prints: true,
    behind: x => PL(`M${x.B.cx - 40} ${x.B.sh + 2}C${x.B.cx - 50} ${x.B.sh - 52} ${x.B.cx + 50} ${x.B.sh - 52} ${x.B.cx + 40} ${x.B.sh + 2}Z`, x.f1, x.line, W),
    torso: x => {
      const { B } = x;
      return (
        PL(torsoPath(B, 3.5, B.hip + 10, 4, 0), x.f1, x.line, W) +
        PL(`M${B.cx - 24} ${B.wa + 4}H${B.cx + 24}L${B.cx + 30} ${B.hip + 4}H${B.cx - 30}Z`, x.f1, x.line, W) +
        L(`M${B.cx - 7} ${B.sh - 2}v24M${B.cx + 7} ${B.sh - 2}v22`, x.c2, 2.2) +
        EF(B.cx - 7, B.sh + 23, 2, 2.4, x.c2) +
        EF(B.cx + 7, B.sh + 21, 2, 2.4, x.c2) +
        PL(`M${B.cx - B.hw - 4} ${B.hip + 2}H${B.cx + B.hw + 4}V${B.hip + 11}H${B.cx - B.hw - 4}Z`, shade(x.c1, 0.1), x.line, W)
      );
    },
    upper: x => sleeveUpper(x, 3.5),
    fore: x => sleeveFore(x, 3.5, shade(x.c1, 0.1)),
  },
  {
    id: 'sweater',
    slot: 'top',
    name: 'Knit sweater',
    c1: '#d95fa8',
    c2: '#f2c12e',
    prints: true,
    torso: x => {
      const { B } = x;
      return (
        PL(torsoPath(B, 3.5, B.hip + 10, 6, 1), x.f1, x.line, W) +
        PL(`M${B.cx - B.hw - 4} ${B.hip + 1}H${B.cx + B.hw + 4}V${B.hip + 11}H${B.cx - B.hw - 4}Z`, x.c2, ink(x.c2), W) +
        L(`M${B.cx - B.nk - 8} ${B.sh - 9}Q${B.cx} ${B.sh + 3} ${B.cx + B.nk + 8} ${B.sh - 9}`, x.c2, 4) +
        L(
          Array.from({ length: 9 }, (_, i) => `M${n(B.cx - B.hw + i * B.hw * 0.25)} ${B.hip + 3}v6`).join(''),
          ink(x.c2),
          1,
        )
      );
    },
    upper: x => sleeveUpper(x, 3.5),
    fore: x => sleeveFore(x, 3.5, x.c2),
  },
  {
    id: 'buttonup',
    slot: 'top',
    name: 'Button-up shirt',
    c1: '#f4f1ec',
    c2: '#3d6fe0',
    prints: true,
    torso: x => {
      const { B } = x;
      return (
        PL(torsoPath(B, 2.5, B.hip + 8, 10, 1), x.f1, x.line, W) +
        L(`M${B.cx} ${B.sh + 2}V${B.hip + 8}`, x.line, 1.4) +
        [B.sh + 14, B.ch + 10, B.wa, B.hip - 4].map(y => EF(B.cx + 3.6, y, 1.8, 1.8, x.c2)).join('') +
        PL(`M${B.cx - B.nk - 6} ${B.sh - 10}L${B.cx - 2} ${B.sh + 4}L${B.cx - 12} ${B.sh + 8}Z`, x.c1, x.line, 1.6) +
        PL(`M${B.cx + B.nk + 6} ${B.sh - 10}L${B.cx + 2} ${B.sh + 4}L${B.cx + 12} ${B.sh + 8}Z`, x.c1, x.line, 1.6)
      );
    },
    upper: x => sleeveShort(x, 30),
  },
  {
    id: 'crop',
    slot: 'top',
    name: 'Crop top',
    c1: '#f08a24',
    c2: '#ffffff',
    prints: true,
    torso: x => PL(torsoPath(x.B, 2.5, x.B.wa - 6, 7, 2), x.f1, x.line, W),
    upper: x => sleeveShort(x, 20),
  },
  {
    id: 'jersey',
    slot: 'top',
    name: 'Sports jersey',
    c1: '#e5483d',
    c2: '#f4f1ec',
    torso: x => {
      const { B } = x;
      return (
        PL(torsoPath(B, 3, B.hip + 8, 12, 2), x.f1, x.line, W) +
        L(`M${B.cx - B.nk - 6} ${B.sh - 9}L${B.cx} ${B.sh + 4}L${B.cx + B.nk + 6} ${B.sh - 9}`, x.c2, 3) +
        `<text x="${B.cx}" y="${B.wa + 6}" text-anchor="middle" font-size="26" font-weight="800" font-family="Fredoka, system-ui, sans-serif" fill="${x.c2}" stroke="${ink(x.c1)}" stroke-width=".8">21</text>`
      );
    },
    upper: x => sleeveShort(x, 26) + L(`M${-x.B.aw - 4} 17h${x.B.aw * 2 + 8}`, x.c2, 3),
  },
  {
    id: 'dress',
    slot: 'top',
    name: 'Sundress',
    c1: '#f2c12e',
    c2: '#ffffff',
    prints: true,
    torso: x => {
      const { B } = x,
        { cx, wa, hw, kn } = B;
      return (
        PL(sym([cx, wa - 2], [[cx + B.ww + 2, wa - 2], [cx + B.ww + 10, wa + 30, cx + hw + 18, kn - 36, cx + hw + 28, kn - 6], [cx + hw * 0.5, kn + 4, cx + 10, kn + 2, cx, kn + 2]], cx), x.f1, x.line, W) +
        L(`M${cx - hw * 0.6} ${kn - 30}l-6 32M${cx} ${kn - 26}v28M${cx + hw * 0.6} ${kn - 30}l6 32`, x.line, 1.2, ' opacity=".5"') +
        PL(bodice(B, 2, 14, B.nk + 4, B.sh + 24, wa + 2), x.f1, x.line, W) +
        PL(`M${cx - B.ww - 3} ${wa - 4}H${cx + B.ww + 3}V${wa + 4}H${cx - B.ww - 3}Z`, x.c2, ink(x.c2), 1.6)
      );
    },
  },
  // ---------- jackets ----------
  {
    id: 'denim',
    slot: 'outer',
    name: 'Denim jacket',
    c1: '#4a6fa5',
    c2: '#e9c46a',
    torso: x => {
      const { B } = x,
        p = PL(panel(B, 5, B.hip + 6, 10), x.f1, x.line, W) + L(`M${B.cx + 14} ${B.ch}h${B.sw - 18}v14h${-(B.sw - 18)}z`, x.c2, 1.2, ' stroke-dasharray="2 2"') + EF(B.cx + 14, B.ch + 30, 1.8, 1.8, x.c2);
      return both(p, B);
    },
    upper: x => sleeveUpper(x, 5),
    fore: x => sleeveFore(x, 5, shade(x.c1, 0.12)),
  },
  {
    id: 'leather',
    slot: 'outer',
    name: 'Leather jacket',
    c1: '#26222b',
    c2: '#c9c4cf',
    torso: x => {
      const { B } = x,
        p = PL(panel(B, 5, B.hip + 4, 8), x.f1, x.line, W) + PL(`M${B.cx + B.nk + 2} ${B.sh - 12}L${B.cx + 30} ${B.sh + 10}L${B.cx + 12} ${B.ch + 4}Z`, light(x.c1, 0.12), x.line, 1.6) + L(`M${B.cx + 10} ${B.ch + 4}V${B.hip + 2}`, x.c2, 1.6);
      return both(p, B);
    },
    upper: x => sleeveUpper(x, 5),
    fore: x => sleeveFore(x, 5) + L(`M${-x.B.aw + 2} ${x.B.Fa - 14}l4 8`, x.c2, 1.6),
  },
  {
    id: 'varsity',
    slot: 'outer',
    name: 'Varsity jacket',
    c1: '#2f6b3f',
    c2: '#f4f1ec',
    torso: x => {
      const { B } = x,
        p = PL(panel(B, 5, B.hip + 6, 9), x.f1, x.line, W) + PL(`M${B.cx + 9} ${B.hip}H${B.cx + B.hw + 6}V${B.hip + 7}H${B.cx + 9}Z`, x.c2, ink(x.c2), 1.4);
      return both(p, B) + `<text x="${B.cx - 24}" y="${B.ch + 22}" text-anchor="middle" font-size="18" font-weight="800" font-family="Fredoka, system-ui, sans-serif" fill="${x.c2}" stroke="${ink(x.c1)}" stroke-width=".8">${(x.name[0] || 'F').toUpperCase()}</text>`;
    },
    upper: x => PL(`M${-x.B.aw - 5} -1C${-x.B.aw - 5} ${n(-x.B.aw * 1.45)} ${x.B.aw + 5} ${n(-x.B.aw * 1.45)} ${x.B.aw + 5} -1L${x.B.aw + 5} ${x.B.U + 3}L${-x.B.aw - 5} ${x.B.U + 3}Z`, x.c2, ink(x.c2), W),
    fore: x => sleeveFore({ ...x, f1: x.c2, line: ink(x.c2) }, 5, x.c1) + L(`M${-x.B.aw - 6} ${x.B.Fa - 6}h${x.B.aw * 2 + 12}`, x.c2, 1.4),
  },
  {
    id: 'labcoat',
    slot: 'outer',
    name: 'Lab coat',
    c1: '#f7f8fb',
    c2: '#7aa7d9',
    torso: x => {
      const { B } = x,
        p = PL(panel(B, 6, B.kn + 8, 9), x.f1, x.line, W) + L(`M${B.cx + 22} ${B.wa + 16}h18`, x.line, 1.4) + PL(`M${B.cx + 22} ${B.ch - 2}h10v12h-10z`, x.c1, x.line, 1.2) + L(`M${B.cx + 25} ${B.ch - 6}v8`, x.c2, 2);
      return both(p, B);
    },
    upper: x => sleeveUpper(x, 5),
    fore: x => sleeveFore(x, 5),
  },
  {
    id: 'vest',
    slot: 'outer',
    name: 'Puffer vest',
    c1: '#f08a24',
    c2: '#26222b',
    torso: x => {
      const { B } = x,
        p = PL(panel(B, 6, B.hip + 4, 4), x.f1, x.line, W) + L([B.ch - 4, B.ch + 16, B.wa + 4, B.wa + 22].map(y => `M${B.cx + 6} ${y}h${B.sw}`).join(''), x.line, 1.2, ' opacity=".6"');
      return both(p, B) + L(`M${B.cx} ${B.sh}V${B.hip + 4}`, x.c2, 2);
    },
  },
  // ---------- bottoms ----------
  {
    id: 'jeans',
    slot: 'bottom',
    name: 'Jeans',
    c1: '#3f5f8f',
    c2: '#e9c46a',
    leg: x => PL(legPath(x.B, 2.5, x.B.hip, x.B.an - 6), x.f1, x.line, W) + PL(`M${n(x.B.cx + x.B.lx - x.B.ank - 4)} ${x.B.an - 14}H${n(x.B.cx + x.B.lx + x.B.ank + 4)}V${x.B.an - 5}H${n(x.B.cx + x.B.lx - x.B.ank - 4)}Z`, shade(x.c1, 0.12), x.line, 1.6),
    torso: x => {
      const { B } = x;
      return PL(seat(B, 2.5, B.wa + 6), x.f1, x.line, W) + L(`M${B.cx - B.ww - 2} ${B.wa + 12}H${B.cx + B.ww + 2}`, x.line, 1.2) + L(`M${B.cx + 2} ${B.wa + 12}V${B.cr - 2}`, x.c2, 1.2, ' stroke-dasharray="2 2"') + EF(B.cx, B.wa + 9, 1.8, 1.8, x.c2);
    },
  },
  {
    id: 'shorts',
    slot: 'bottom',
    name: 'Shorts',
    c1: '#c9b48a',
    c2: '#7a5a3a',
    prints: true,
    leg: x => PL(legPath(x.B, 3, x.B.hip, x.B.kn - 26), x.f1, x.line, W),
    torso: x => PL(seat(x.B, 3, x.B.wa + 6), x.f1, x.line, W) + L(`M${x.B.cx - x.B.ww - 2} ${x.B.wa + 12}H${x.B.cx + x.B.ww + 2}`, x.line, 1.2),
  },
  {
    id: 'cargo',
    slot: 'bottom',
    name: 'Cargo pants',
    c1: '#6b7a4a',
    c2: '#3f4a2a',
    prints: true,
    leg: x => {
      const { B } = x,
        px = B.cx + B.lx + B.th * 0.82;
      return PL(legPath(B, 3, B.hip, B.an - 6), x.f1, x.line, W) + PL(`M${n(px - 12)} ${B.kn - 30}h13v18h-13z`, x.f1, x.line, 1.6) + L(`M${n(px - 12)} ${B.kn - 25}h13`, x.line, 1.2);
    },
    torso: x => PL(seat(x.B, 3, x.B.wa + 6), x.f1, x.line, W) + L(`M${x.B.cx - x.B.ww - 2} ${x.B.wa + 12}H${x.B.cx + x.B.ww + 2}`, x.line, 1.2),
  },
  {
    id: 'skirt',
    slot: 'bottom',
    name: 'Pleated skirt',
    c1: '#2a2a3a',
    c2: '#e5483d',
    prints: true,
    print: 'plaid',
    torso: x => {
      const { cx, wa, ww, hw, kn } = x.B;
      return (
        PL(sym([cx, wa + 2], [[cx + ww + 2, wa + 2], [cx + ww + 8, wa + 22, cx + hw + 14, kn - 44, cx + hw + 20, kn - 22], [cx + hw * 0.5, kn - 16, cx + 10, kn - 18, cx, kn - 18]], cx), x.f1, x.line, W) +
        L([-0.66, -0.33, 0, 0.33, 0.66].map(t => `M${n(cx + t * ww)} ${wa + 10}L${n(cx + t * (hw + 18))} ${kn - 20}`).join(''), x.line, 1.1, ' opacity=".55"')
      );
    },
  },
  {
    id: 'overalls',
    slot: 'bottom',
    name: 'Overalls',
    c1: '#4a6fa5',
    c2: '#f2c12e',
    over: true,
    prints: true,
    leg: x => PL(legPath(x.B, 3, x.B.hip, x.B.an - 8), x.f1, x.line, W),
    torso: x => {
      const { B } = x,
        { cx, ch, wa } = B;
      return (
        PL(seat(B, 3, wa + 2), x.f1, x.line, W) +
        PL(`M${cx - 22} ${ch - 4}H${cx + 22}V${wa + 6}H${cx - 22}Z`, x.f1, x.line, W) +
        PL(`M${cx - 10} ${ch + 4}h20v14h-20z`, x.f1, x.line, 1.4) +
        both(PL(`M${cx + 16} ${ch - 2}L${cx + B.sw - 12} ${B.sh - 6}L${cx + B.sw - 4} ${B.sh - 2}L${cx + 22} ${ch + 2}Z`, x.f1, x.line, 1.6) + E(cx + 18, ch + 2, 2.6, 2.6, x.c2, 1.2), B)
      );
    },
  },
  {
    id: 'leggings',
    slot: 'bottom',
    name: 'Leggings',
    c1: '#26222b',
    c2: '#7a55c7',
    prints: true,
    leg: x => PL(legPath(x.B, 1, x.B.hip, x.B.an - 2), x.f1, x.line, W),
    torso: x => PL(seat(x.B, 1, x.B.wa + 4), x.f1, x.line, W),
  },
  {
    id: 'joggers',
    slot: 'bottom',
    name: 'Joggers',
    c1: '#8a8f99',
    c2: '#f4f1ec',
    leg: x => {
      const { B } = x,
        fx = B.cx + B.lx;
      return PL(legPath(B, 4, B.hip, B.an - 12), x.f1, x.line, W) + PL(`M${n(fx - B.ank - 3)} ${B.an - 14}H${n(fx + B.ank + 3)}V${B.an - 4}H${n(fx - B.ank - 3)}Z`, shade(x.c1, 0.15), x.line, 1.6) + L(`M${n(B.cx + B.lx + B.th + 3)} ${B.hip + 4}L${n(fx + B.ank + 4)} ${B.an - 16}`, x.c2, 2.4);
    },
    torso: x => PL(seat(x.B, 4, x.B.wa + 4), x.f1, x.line, W) + PL(`M${x.B.cx - x.B.ww - 5} ${x.B.wa + 2}H${x.B.cx + x.B.ww + 5}V${x.B.wa + 10}H${x.B.cx - x.B.ww - 5}Z`, shade(x.c1, 0.15), x.line, 1.6) + L(`M${x.B.cx - 3} ${x.B.wa + 8}l-3 12M${x.B.cx + 3} ${x.B.wa + 8}l3 12`, x.c2, 1.6),
  },
  // ---------- socks ----------
  {
    id: 'socks',
    slot: 'legs',
    name: 'Ankle socks',
    c1: '#f4f1ec',
    c2: '#e5483d',
    prints: true,
    leg: x => PL(legPath(x.B, 1.2, x.B.an - 22, x.B.an), x.f1, x.line, W) + L(`M${n(x.B.cx + x.B.lx - x.B.ank - 1)} ${x.B.an - 18}h${n(x.B.ank * 2 + 2)}`, x.c2, 2.4) + sockFoot(x),
  },
  {
    id: 'kneesocks',
    slot: 'legs',
    name: 'Knee socks',
    c1: '#f4f1ec',
    c2: '#3d6fe0',
    prints: true,
    leg: x => PL(legPath(x.B, 1.2, x.B.kn + 10, x.B.an), x.f1, x.line, W) + L(`M${n(x.B.cx + x.B.lx - x.B.th * 0.8)} ${x.B.kn + 16}h${n(x.B.th * 1.6)}M${n(x.B.cx + x.B.lx - x.B.th * 0.8)} ${x.B.kn + 22}h${n(x.B.th * 1.6)}`, x.c2, 2.4) + sockFoot(x),
  },
  {
    id: 'thighhighs',
    slot: 'legs',
    name: 'Striped thigh-highs',
    c1: '#f4f1ec',
    c2: '#d95fa8',
    print: 'stripes',
    prints: true,
    leg: x => PL(legPath(x.B, 1.2, x.B.kn - 40, x.B.an), x.f1, x.line, W) + sockFoot(x),
  },
  {
    id: 'warmers',
    slot: 'legs',
    name: 'Leg warmers',
    c1: '#2bb7c4',
    c2: '#f2c12e',
    prints: true,
    print: 'stripes',
    leg: x => {
      const { B } = x;
      return PL(legPath(B, 4, B.kn + 4, B.an - 2), x.f1, x.line, W) + L(Array.from({ length: 6 }, (_, i) => `M${n(B.cx + B.lx - B.th * 0.7 + i * B.th * 0.28)} ${B.kn + 8}v${B.an - B.kn - 14}`).join(''), x.line, 1, ' opacity=".35"');
    },
  },
  // ---------- shoes ----------
  {
    id: 'sneakers',
    slot: 'feet',
    name: 'Sneakers',
    c1: '#f4f1ec',
    c2: '#e5483d',
    leg: x => shoe(x, 0, 4),
  },
  {
    id: 'hightops',
    slot: 'feet',
    name: 'High-tops',
    c1: '#e5483d',
    c2: '#f4f1ec',
    leg: x => shoe(x, 18, 4) + `<circle cx="${n(x.B.cx + x.B.lx + x.B.ank + 1)}" cy="${x.B.an - 8}" r="4.2" fill="${x.c2}" stroke="${ink(x.c1)}" stroke-width="1"/>`,
  },
  {
    id: 'platforms',
    slot: 'feet',
    name: 'Platform sneakers',
    c1: '#f4f1ec',
    c2: '#7a55c7',
    leg: x => shoe(x, 4, 12),
  },
  {
    id: 'boots',
    slot: 'feet',
    name: 'Combat boots',
    c1: '#2a2228',
    c2: '#c9c4cf',
    leg: x => {
      const { B } = x,
        fx = B.cx + B.lx;
      return (
        PL(legPath(B, 3, B.kn + 16, B.an), x.c1, x.line, W) +
        shoe(x, 0, 6, true) +
        L(Array.from({ length: 5 }, (_, i) => `M${n(fx - 4)} ${B.kn + 22 + i * 8}l8 3`).join(''), x.c2, 1.6)
      );
    },
  },
  {
    id: 'rainboots',
    slot: 'feet',
    name: 'Rain boots',
    c1: '#f2c12e',
    c2: '#3d6fe0',
    leg: x => {
      const { B } = x,
        fx = B.cx + B.lx;
      return PL(legPath(B, 4, B.kn + 4, B.an), x.c1, x.line, W) + shoe(x, 0, 5, true) + L(`M${n(fx - 4)} ${B.kn + 14}v${B.an - B.kn - 24}`, '#ffffff', 2.4, ' opacity=".45"') + L(`M${n(fx - B.th)} ${B.kn + 7}h${n(B.th * 2)}`, x.c2, 3);
    },
  },
  {
    id: 'sandals',
    slot: 'feet',
    name: 'Sandals',
    c1: '#8a5a32',
    c2: '#e9c46a',
    leg: x => {
      const { B } = x,
        fx = B.cx + B.lx,
        a = B.ank;
      return PL(`M${n(fx - a - 7)} ${B.so - 1}h${n(a * 2 + 14)}v5h${n(-a * 2 - 14)}z`, x.c2, ink(x.c2), 1.4) + L(`M${n(fx - a - 4)} ${B.an + 6}L${n(fx + a + 4)} ${B.an + 2}M${n(fx - a - 2)} ${B.so - 6}L${n(fx + a + 2)} ${B.so - 8}`, x.c1, 3.4);
    },
  },
  // ---------- hats ----------
  {
    id: 'beanie',
    slot: 'hat',
    name: 'Beanie',
    c1: '#e5483d',
    c2: '#f4f1ec',
    prints: true,
    hatLow: x => PL('M26 40C24 10 44-2 60-2S96 10 94 40Z', x.f1, x.line, W) + PL('M23 32H97Q99 38 97 44H23Q21 38 23 32Z', x.c1, x.line, W) + L('M30 34v8M38 34v8M46 34v8M54 34v8M62 34v8M70 34v8M78 34v8M86 34v8', x.line, 1, ' opacity=".5"') + E(60, -4, 8, 8, x.c2, 1.6),
  },
  {
    id: 'cap',
    slot: 'hat',
    name: 'Cap',
    c1: '#3d6fe0',
    c2: '#f4f1ec',
    hatLow: x => PL('M28 38C28 12 44 4 60 4S92 12 92 38Z', x.f1, x.line, W) + PL('M28 36C40 30 96 30 106 41 94 48 40 46 28 41Z', x.c2, ink(x.c2), W) + E(60, 5, 3, 2.4, x.c2, 1.2),
  },
  {
    id: 'backcap',
    slot: 'hat',
    name: 'Backwards cap',
    c1: '#26222b',
    c2: '#e5483d',
    hatBack: x => PL('M78 10C92 2 110 4 114 12 106 17 92 17 84 19Z', x.c2, ink(x.c2), W),
    hatLow: x => PL('M28 38C28 12 44 4 60 4S92 12 92 38Z', x.f1, x.line, W) + PL('M48 38q12-10 24 0', 'none', x.line, 1.6) + E(60, 5, 3, 2.4, x.c2, 1.2),
  },
  {
    id: 'bucket',
    slot: 'hat',
    name: 'Bucket hat',
    c1: '#f2c12e',
    c2: '#3aa356',
    prints: true,
    hatLow: x => PL('M32 34C32 10 46 4 60 4S88 10 88 34Z', x.f1, x.line, W) + PL('M20 46L32 32H88L100 46Q60 54 20 46Z', x.f1, x.line, W) + L('M33 31h54', x.c2, 3),
  },
  {
    id: 'tophat',
    slot: 'hat',
    name: 'Top hat',
    c1: '#26222b',
    c2: '#d95fa8',
    hatHigh: x => PL('M40 26H80V-18H40Z', x.f1, x.line, W) + PL('M40 18H80V26H40Z', x.c2, ink(x.c2), 1.6) + E(60, 26, 34, 6, x.c1, W),
  },
  {
    id: 'witch',
    slot: 'hat',
    name: 'Witch hat',
    c1: '#3a2a5a',
    c2: '#f2c12e',
    hatHigh: x => E(60, 26, 44, 8, x.c1, W) + PL('M36 24C44 4 52-20 70-40 64-22 76-8 84 24Z', x.f1, x.line, W) + PL('M38 16H82L84 24H36Z', x.c2, ink(x.c2), 1.6) + PL('M57 16h8v8h-8z', x.c1, x.c2, 1.6),
  },
  {
    id: 'party',
    slot: 'hat',
    name: 'Party hat',
    c1: '#2bb7c4',
    c2: '#f2c12e',
    print: 'dots',
    prints: true,
    hatHigh: x => PL('M60-26L76 24H44Z', x.f1, x.line, W) + E(60, -27, 5.6, 5.6, x.c2, 1.4) + L('M38 26l-6 10M82 26l6 10', x.line, 1.2),
  },
  {
    id: 'crown',
    slot: 'hat',
    name: 'Crown',
    c1: '#f2c12e',
    c2: '#e5483d',
    hatHigh: x => PL('M38 26L42 4 51 16 60-2 69 16 78 4 82 26Z', x.c1, ink(x.c1), W) + E(60, 18, 3.4, 3.4, x.c2, 1.2) + E(46, 21, 2.4, 2.4, '#3d6fe0', 1) + E(74, 21, 2.4, 2.4, '#3aa356', 1),
  },
  {
    id: 'flowers',
    slot: 'hat',
    name: 'Flower crown',
    c1: '#f7a6c4',
    c2: '#f2c12e',
    hatLow: x => {
      const fl = (cx: number, cy: number, c: string) =>
        [0, 72, 144, 216, 288].map(a => `<ellipse cx="${n(cx + Math.cos((a * Math.PI) / 180) * 4.2)}" cy="${n(cy + Math.sin((a * Math.PI) / 180) * 4.2)}" rx="3.6" ry="3.6" fill="${c}" stroke="${ink(c)}" stroke-width=".9"/>`).join('') + EF(cx, cy, 2.4, 2.4, x.c2);
      return (
        L('M24 36Q60 18 96 36', '#4f9a4a', 3.4) +
        F('M34 30l-6-4 8 0zM86 30l6-4-8 0zM60 24l-4-6 6 2z', '#4f9a4a') +
        fl(28, 36, x.c1) +
        fl(44, 28, '#ffffff') +
        fl(60, 25, x.c1) +
        fl(76, 28, mix(x.c1, '#9b7be0', 0.6)) +
        fl(92, 36, x.c1)
      );
    },
  },
  {
    id: 'bow',
    slot: 'hat',
    name: 'Big bow',
    c1: '#e5483d',
    c2: '#ffffff',
    prints: true,
    print: 'dots',
    hatHigh: x => PL('M80 20C70 6 62 10 66 22 62 32 70 36 80 24 90 36 98 32 94 22 98 10 90 6 80 20Z', x.f1, x.line, W) + E(80, 22, 4, 4.4, x.c1, 1.6),
  },
  {
    id: 'headphones',
    slot: 'hat',
    name: 'Headphones',
    c1: '#26222b',
    c2: '#2bb7c4',
    hatHigh: x => thick('M20 52C16 0 104 0 100 52', x.c1, 5, 1.6) + PL('M12 46h14v26h-14z', x.c2, ink(x.c2), W) + PL('M94 46h14v26h-14z', x.c2, ink(x.c2), W) + E(19, 59, 3, 6, x.c1, 1.2) + E(101, 59, 3, 6, x.c1, 1.2),
  },
  {
    id: 'halo',
    slot: 'hat',
    name: 'Halo',
    c1: '#f2c12e',
    c2: '#fff6c9',
    hatHigh: x => `<ellipse cx="60" cy="-8" rx="26" ry="7" fill="none" stroke="${x.c2}" stroke-width="9" opacity=".45"/><ellipse cx="60" cy="-8" rx="26" ry="7" fill="none" stroke="${x.c1}" stroke-width="4"/>`,
  },
  // ---------- glasses ----------
  {
    id: 'roundglasses',
    slot: 'face',
    name: 'Round glasses',
    c1: '#3a2a24',
    c2: '#bfe6ff',
    face: x => `<circle cx="42" cy="58" r="13" fill="${x.c2}" fill-opacity=".22" stroke="${x.c1}" stroke-width="2.6"/><circle cx="78" cy="58" r="13" fill="${x.c2}" fill-opacity=".22" stroke="${x.c1}" stroke-width="2.6"/>` + L('M55 57q5-4 10 0M29 56L16 52M91 56l13-4', x.c1, 2.4),
  },
  {
    id: 'squareglasses',
    slot: 'face',
    name: 'Square glasses',
    c1: '#26222b',
    c2: '#bfe6ff',
    face: x => `<rect x="28" y="48" width="28" height="21" rx="5" fill="${x.c2}" fill-opacity=".2" stroke="${x.c1}" stroke-width="3"/><rect x="64" y="48" width="28" height="21" rx="5" fill="${x.c2}" fill-opacity=".2" stroke="${x.c1}" stroke-width="3"/>` + L('M56 55h8M28 54L15 50M92 54l13-4', x.c1, 2.6),
  },
  {
    id: 'shutters',
    slot: 'face',
    name: 'Shutter shades',
    c1: '#e5483d',
    c2: '#ffffff',
    face: x => {
      const lens = (xx: number) => `<rect x="${xx}" y="48" width="30" height="20" rx="4" fill="none" stroke="${x.c1}" stroke-width="3"/>` + L(`M${xx + 2} 53h26M${xx + 2} 58h26M${xx + 2} 63h26`, x.c1, 2.2);
      return lens(26) + lens(64) + L('M56 56h8M26 54l-12-4M94 54l12-4', x.c1, 2.6);
    },
  },
  {
    id: 'sunglasses',
    slot: 'face',
    name: 'Sunglasses',
    c1: '#26222b',
    c2: '#3a2a5a',
    face: x => PL('M26 50H56Q58 64 48 68 34 70 28 62Z', x.c2, x.c1, 2.6) + PL('M94 50H64Q62 64 72 68 86 70 92 62Z', x.c2, x.c1, 2.6) + L('M56 52h8M26 51l-12-3M94 51l12-3', x.c1, 2.6) + L('M32 54l6 6M70 54l6 6', '#ffffff', 2, ' opacity=".55"'),
  },
  {
    id: 'goggles',
    slot: 'face',
    name: 'Goggles',
    c1: '#8a5a32',
    c2: '#7ad3c9',
    face: x => thick('M14 34Q60 22 106 34', x.c1, 6, 1.4) + `<circle cx="44" cy="30" r="11" fill="${x.c2}" stroke="#c9b48a" stroke-width="4"/><circle cx="76" cy="30" r="11" fill="${x.c2}" stroke="#c9b48a" stroke-width="4"/>` + L('M39 26l4-4M71 26l4-4', '#ffffff', 2.2, ' opacity=".7"'),
  },
  {
    id: 'eyepatch',
    slot: 'face',
    name: 'Eye patch',
    c1: '#26222b',
    c2: '#f2c12e',
    face: x => L('M16 36L104 70', x.c1, 2.2) + PL('M66 50Q78 44 90 50 92 64 78 70 66 64 66 50Z', x.c1, ink(x.c1), 1.6),
  },
  {
    id: 'bandaid',
    slot: 'face',
    name: 'Plaster',
    c1: '#f2c9a0',
    c2: '#e5a87a',
    face: x => `<g transform="rotate(-24 30 78)">${PL('M18 74h24v8h-24z', x.c1, ink(x.c1), 1.2)}${F('M27 75h6v6h-6z', x.c2)}</g>`,
  },
  // ---------- earrings ----------
  {
    id: 'studs',
    slot: 'jewel',
    name: 'Studs',
    c1: '#e6e9ef',
    c2: '#2bb7c4',
    jewel: (x, rx, ry) => E(rx, ry, 1.8, 1.8, x.c1, 1) + E(rx - 2, ry - 7, 1.6, 1.6, x.c2, 1),
  },
  {
    id: 'hoops',
    slot: 'jewel',
    name: 'Hoops',
    c1: '#f2c12e',
    c2: '#f2c12e',
    jewel: (x, rx, ry) => `<circle cx="${rx}" cy="${ry + 4}" r="4.6" fill="none" stroke="${ink(x.c1)}" stroke-width="3"/><circle cx="${rx}" cy="${ry + 4}" r="4.6" fill="none" stroke="${x.c1}" stroke-width="1.8"/>`,
  },
  {
    id: 'dangles',
    slot: 'jewel',
    name: 'Heart dangles',
    c1: '#c9c4cf',
    c2: '#e5483d',
    jewel: (x, rx, ry) => L(`M${rx} ${ry}v6`, x.c1, 1.2) + PL(`M${rx} ${ry + 13}C${rx - 6} ${ry + 9} ${rx - 4} ${ry + 5} ${rx - 1.6} ${ry + 5.6}${''}C${rx - 0.8} ${ry + 5.8} ${rx} ${ry + 6.6} ${rx} ${ry + 7.4}C${rx} ${ry + 6.6} ${rx + 0.8} ${ry + 5.8} ${rx + 1.6} ${ry + 5.6}C${rx + 4} ${ry + 5} ${rx + 6} ${ry + 9} ${rx} ${ry + 13}Z`, x.c2, ink(x.c2), 1),
  },
  // ---------- neck ----------
  {
    id: 'collar',
    slot: 'neck',
    name: 'Collar with tag',
    c1: '#e5483d',
    c2: '#f2c12e',
    torso: x => collar(x) + L(`M${x.B.cx} ${(x.B.sh + 8) + 7}v4`, '#c9c4cf', 1.6) + E(x.B.cx, (x.B.sh + 8) + 15, 5, 5, x.c2, 1.4),
  },
  {
    id: 'bell',
    slot: 'neck',
    name: 'Bell collar',
    c1: '#3d6fe0',
    c2: '#f2c12e',
    torso: x => collar(x) + E(x.B.cx, (x.B.sh + 8) + 13, 6, 6, x.c2, 1.4) + L(`M${x.B.cx - 4} ${(x.B.sh + 8) + 13}h8M${x.B.cx} ${(x.B.sh + 8) + 13}v5`, ink(x.c2), 1.2),
  },
  {
    id: 'spiked',
    slot: 'neck',
    name: 'Spiked collar',
    c1: '#1f1c22',
    c2: '#d9dce2',
    torso: x => collar(x) + F([-24, -12, 0, 12, 24].map(d => `M${x.B.cx + d - 3} ${(x.B.sh + 8) + 2 + Math.abs(d) * -0.2}l3 8 3-8z`).join(''), x.c2),
  },
  {
    id: 'bandana',
    slot: 'neck',
    name: 'Bandana',
    c1: '#e5483d',
    c2: '#ffffff',
    prints: true,
    print: 'paws',
    torso: x => PL(`M${x.B.cx - x.B.nk - 14} ${(x.B.sh + 8) - 10}L${x.B.cx + x.B.nk + 14} ${(x.B.sh + 8) - 10}L${x.B.cx} ${(x.B.sh + 8) + 30}Z`, x.f1, x.line, W),
  },
  {
    id: 'scarf',
    slot: 'neck',
    name: 'Scarf',
    c1: '#3aa356',
    c2: '#f4f1ec',
    prints: true,
    print: 'stripes',
    torso: x => {
      const { B } = x;
      return PL(`M${B.cx + 6} ${B.sh}L${B.cx + 22} ${B.sh}L${B.cx + 26} ${B.wa}L${B.cx + 10} ${B.wa + 2}Z`, x.f1, x.line, W) + PL(`M${B.cx - B.nk - 14} ${B.sh - 14}Q${B.cx} ${B.sh - 4} ${B.cx + B.nk + 14} ${B.sh - 14}L${B.cx + B.nk + 16} ${B.sh}Q${B.cx} ${B.sh + 12} ${B.cx - B.nk - 16} ${B.sh}Z`, x.f1, x.line, W) + L(`M${B.cx + 12} ${B.wa + 2}v6M${B.cx + 17} ${B.wa + 1}v6M${B.cx + 22} ${B.wa}v6`, x.c1, 2);
    },
  },
  {
    id: 'bowtie',
    slot: 'neck',
    name: 'Bow tie',
    c1: '#e5483d',
    c2: '#ffffff',
    prints: true,
    print: 'dots',
    torso: x => PL(`M${x.B.cx} ${(x.B.sh + 8) + 2}L${x.B.cx - 14} ${(x.B.sh + 8) - 6}V${(x.B.sh + 8) + 10}ZM${x.B.cx} ${(x.B.sh + 8) + 2}L${x.B.cx + 14} ${(x.B.sh + 8) - 6}V${(x.B.sh + 8) + 10}Z`, x.f1, x.line, W) + E(x.B.cx, (x.B.sh + 8) + 2, 3.4, 3.4, x.c1, 1.4),
  },
  {
    id: 'necktie',
    slot: 'neck',
    name: 'Necktie',
    c1: '#3d6fe0',
    c2: '#f2c12e',
    prints: true,
    print: 'stripes',
    torso: x => PL(`M${x.B.cx - 5} ${(x.B.sh + 8) - 2}H${x.B.cx + 5}L${x.B.cx + 3} ${(x.B.sh + 8) + 6}L${x.B.cx + 8} ${x.B.wa}L${x.B.cx} ${x.B.wa + 10}L${x.B.cx - 8} ${x.B.wa}L${x.B.cx - 3} ${(x.B.sh + 8) + 6}Z`, x.f1, x.line, W),
  },
  {
    id: 'choker',
    slot: 'neck',
    name: 'Choker',
    c1: '#26222b',
    c2: '#d95fa8',
    torso: x => thick(`M${x.B.cx - x.B.nk - 8} ${(x.B.sh + 8) - 8}Q${x.B.cx} ${(x.B.sh + 8) + 2} ${x.B.cx + x.B.nk + 8} ${(x.B.sh + 8) - 8}`, x.c1, 3.6, 1) + PL(`M${x.B.cx} ${(x.B.sh + 8) + 9}C${x.B.cx - 6} ${(x.B.sh + 8) + 4} ${x.B.cx - 4} ${(x.B.sh + 8) - 1} ${x.B.cx} ${(x.B.sh + 8) + 2}C${x.B.cx + 4} ${(x.B.sh + 8) - 1} ${x.B.cx + 6} ${(x.B.sh + 8) + 4} ${x.B.cx} ${(x.B.sh + 8) + 9}Z`, x.c2, ink(x.c2), 1.2),
  },
  {
    id: 'locket',
    slot: 'neck',
    name: 'Heart locket',
    c1: '#f2c12e',
    c2: '#e5483d',
    torso: x => L(`M${x.B.cx - x.B.nk - 6} ${(x.B.sh + 8) - 8}L${x.B.cx} ${(x.B.sh + 8) + 18}L${x.B.cx + x.B.nk + 6} ${(x.B.sh + 8) - 8}`, x.c1, 1.4) + PL(`M${x.B.cx} ${(x.B.sh + 8) + 30}C${x.B.cx - 10} ${(x.B.sh + 8) + 22} ${x.B.cx - 7} ${(x.B.sh + 8) + 14} ${x.B.cx} ${(x.B.sh + 8) + 18}C${x.B.cx + 7} ${(x.B.sh + 8) + 14} ${x.B.cx + 10} ${(x.B.sh + 8) + 22} ${x.B.cx} ${(x.B.sh + 8) + 30}Z`, x.c2, x.c1, 1.6),
  },
  // ---------- wrists ----------
  {
    id: 'gloves',
    slot: 'hands',
    name: 'Gloves',
    c1: '#f4f1ec',
    c2: '#3d6fe0',
    hand: x => {
      const { Fa, hr, aw } = x.B;
      return E(0, Fa + hr * 0.45, hr + 1, hr * 1.05 + 1, x.c1, W) + PL(`M${n(-aw * 0.9 - 2)} ${Fa - 8}H${n(aw * 0.9 + 2)}V${Fa + 2}H${n(-aw * 0.9 - 2)}Z`, x.c2, ink(x.c2), 1.6) + L(`M${n(-hr * 0.35)} ${n(Fa + hr * 1.4)}v${n(-hr * 0.5)}M${n(hr * 0.35)} ${n(Fa + hr * 1.4)}v${n(-hr * 0.5)}`, ink(x.c1), 1.4);
    },
  },
  {
    id: 'fingerless',
    slot: 'hands',
    name: 'Fingerless gloves',
    c1: '#26222b',
    c2: '#e5483d',
    hand: x => {
      const { Fa, hr, aw } = x.B;
      return PL(`M${n(-aw * 0.9 - 1.5)} ${Fa - 12}H${n(aw * 0.9 + 1.5)}L${n(hr + 1)} ${n(Fa + hr * 0.6)}Q0 ${n(Fa + hr * 0.9)} ${n(-hr - 1)} ${n(Fa + hr * 0.6)}Z`, x.c1, ink(x.c1), W) + L(`M${n(-aw * 0.9)} ${Fa - 8}h${n(aw * 1.8)}`, x.c2, 1.8);
    },
  },
  {
    id: 'kandi',
    slot: 'hands',
    name: 'Kandi bracelets',
    c1: '#ff5fa8',
    c2: '#2bd6f0',
    hand: x => {
      const { Fa, aw } = x.B,
        cols = [x.c1, '#f2e94a', x.c2, '#7cf27a', x.c1, '#b07af0'];
      return [Fa - 10, Fa - 4]
        .map((y, r) => cols.map((c, i) => `<circle cx="${n(-aw * 0.9 + 1 + i * ((aw * 1.8 - 2) / 5))}" cy="${y}" r="2.6" fill="${r ? cols[(i + 2) % 6] : c}" stroke="${ink(c)}" stroke-width=".8"/>`).join(''))
        .join('');
    },
  },
  {
    id: 'sweatband',
    slot: 'hands',
    name: 'Sweatbands',
    c1: '#f4f1ec',
    c2: '#e5483d',
    hand: x => {
      const { Fa, aw } = x.B;
      return PL(`M${n(-aw * 0.9 - 3)} ${Fa - 14}H${n(aw * 0.9 + 3)}V${Fa - 2}H${n(-aw * 0.9 - 3)}Z`, x.c1, ink(x.c1), 1.6) + L(`M${n(-aw * 0.9 - 3)} ${Fa - 8}h${n(aw * 1.8 + 6)}`, x.c2, 2.4);
    },
  },
  {
    id: 'watch',
    slot: 'hands',
    name: 'Watch',
    c1: '#26222b',
    c2: '#bfe6ff',
    hand: x => {
      const { Fa, aw } = x.B;
      return PL(`M${n(-aw * 0.9 - 1)} ${Fa - 10}H${n(aw * 0.9 + 1)}V${Fa - 4}H${n(-aw * 0.9 - 1)}Z`, x.c1, ink(x.c1), 1.4) + E(0, Fa - 7, 5, 5, x.c2, 1.6);
    },
  },
  // ---------- on the back ----------
  {
    id: 'backpack',
    slot: 'back',
    name: 'Backpack',
    c1: '#f08a24',
    c2: '#26222b',
    behind: x => PL(`M${x.B.cx - x.B.sw - 4} ${x.B.sh + 8}Q${x.B.cx} ${x.B.sh - 6} ${x.B.cx + x.B.sw + 4} ${x.B.sh + 8}V${x.B.wa + 14}Q${x.B.cx} ${x.B.wa + 24} ${x.B.cx - x.B.sw - 4} ${x.B.wa + 14}Z`, x.f1, x.line, W),
    torso: x => both(PL(`M${x.B.cx + x.B.nk + 6} ${x.B.sh - 8}L${x.B.cx + x.B.nk + 14} ${x.B.sh - 8}L${x.B.cx + x.B.sw - 2} ${x.B.ch + 12}L${x.B.cx + x.B.sw - 10} ${x.B.ch + 14}Z`, x.c2, ink(x.c2), 1.6), x.B),
    prints: true,
  },
  {
    id: 'cape',
    slot: 'back',
    name: 'Cape',
    c1: '#7a1f2a',
    c2: '#f2c12e',
    behind: x => PL(`M${x.B.cx - x.B.sw} ${x.B.sh - 6}C${x.B.cx - x.B.sw - 26} ${x.B.wa} ${x.B.cx - x.B.hw - 36} ${x.B.kn} ${x.B.cx - x.B.hw - 40} ${x.B.kn + 24}Q${x.B.cx} ${x.B.kn + 40} ${x.B.cx + x.B.hw + 40} ${x.B.kn + 24}C${x.B.cx + x.B.hw + 36} ${x.B.kn} ${x.B.cx + x.B.sw + 26} ${x.B.wa} ${x.B.cx + x.B.sw} ${x.B.sh - 6}Z`, x.f1, x.line, W),
    torso: x => E(x.B.cx - x.B.nk - 8, x.B.sh - 4, 4, 4, x.c2, 1.4) + E(x.B.cx + x.B.nk + 8, x.B.sh - 4, 4, 4, x.c2, 1.4) + L(`M${x.B.cx - x.B.nk - 4} ${x.B.sh - 4}h${x.B.nk * 2 + 8}`, x.c2, 1.6),
  },
  {
    id: 'guitar',
    slot: 'back',
    name: 'Guitar',
    c1: '#c0392b',
    c2: '#26222b',
    behind: x => `<g transform="rotate(-38 ${x.B.cx} ${x.B.wa})">${PL(`M${x.B.cx - 6} ${x.B.sh - 70}h12v110h-12z`, '#8a5a32', '#4a2f1a', W)}${PL(`M${x.B.cx - 30} ${x.B.wa + 10}C${x.B.cx - 34} ${x.B.wa - 20} ${x.B.cx - 14} ${x.B.wa - 26} ${x.B.cx} ${x.B.wa - 14}C${x.B.cx + 14} ${x.B.wa - 26} ${x.B.cx + 34} ${x.B.wa - 20} ${x.B.cx + 30} ${x.B.wa + 10}C${x.B.cx + 36} ${x.B.wa + 40} ${x.B.cx + 20} ${x.B.wa + 56} ${x.B.cx} ${x.B.wa + 56}C${x.B.cx - 20} ${x.B.wa + 56} ${x.B.cx - 36} ${x.B.wa + 40} ${x.B.cx - 30} ${x.B.wa + 10}Z`, x.c1, ink(x.c1), W)}${PL(`M${x.B.cx - 8} ${x.B.sh - 84}h16v16h-16z`, x.c2, ink(x.c2), 1.6)}</g>`,
    torso: x => thick(`M${x.B.cx + x.B.sw - 6} ${x.B.sh - 4}L${x.B.cx - x.B.ww + 2} ${x.B.hip - 4}`, x.c2, 5, 1.2),
  },
  // ---------- held ----------
  {
    id: 'plush',
    slot: 'held',
    name: 'Plushie',
    c1: '#c99a6a',
    c2: '#f4e1c8',
    held: x => `<g transform="translate(4 14)">${E(-7, -16, 4, 4, x.c1, 1.4)}${E(7, -16, 4, 4, x.c1, 1.4)}${E(0, 6, 10, 11, x.c1, 1.6)}${E(0, -9, 9, 8.5, x.c1, 1.6)}${EF(0, -6, 4, 3, x.c2)}${EF(-3.4, -11, 1.3, 1.6, '#26222b')}${EF(3.4, -11, 1.3, 1.6, '#26222b')}${EF(0, -7.4, 1.4, 1, '#26222b')}${EF(0, 7, 5, 6, x.c2)}</g>`,
  },
  {
    id: 'coffee',
    slot: 'held',
    name: 'Coffee',
    c1: '#f4f1ec',
    c2: '#8a5a32',
    held: x => PL('M-9-14H9L7 14H-7Z', x.c1, ink(x.c1), 1.6) + PL('M-8.6-4H8.6L8 5H-8Z', x.c2, ink(x.c2), 1.2) + PL('M-11-18H11V-13H-11Z', x.c1, ink(x.c1), 1.4) + L('M-2-24q3-4 0-8M4-24q3-4 0-8', '#ffffff', 1.4, ' opacity=".7"'),
  },
  {
    id: 'boba',
    slot: 'held',
    name: 'Bubble tea',
    c1: '#e9c39a',
    c2: '#3a2a24',
    held: x => thick('M3-16L8-32', '#e5483d', 2.6, 1) + PL('M-10-16H10L8 16H-8Z', '#ffffff', '#b9b2bd', 1.4, ' fill-opacity=".55"') + F('M-9.4-8H9.4L8 15H-8Z', x.c1) + F('M-5 12a2.2 2.2 0 1 0 .1 0M0 13a2.2 2.2 0 1 0 .1 0M5 12a2.2 2.2 0 1 0 .1 0M-2 8a2.2 2.2 0 1 0 .1 0M3 8a2.2 2.2 0 1 0 .1 0', x.c2) + PL('M-11-18H11V-14H-11Z', '#ffffff', '#b9b2bd', 1.2),
  },
  {
    id: 'phone',
    slot: 'held',
    name: 'Flip phone',
    c1: '#c9c4cf',
    c2: '#7ad3ff',
    held: x => PL('M-7-26H7V-2H-7Z', x.c1, ink(x.c1), 1.6) + PL('M-5-23H5V-9H-5Z', x.c2, ink(x.c2), 1) + PL('M-7 0H7V20H-7Z', x.c1, ink(x.c1), 1.6) + F('M-4 4h2v2h-2zM-1 4h2v2h-2zM2 4h2v2h-2zM-4 8h2v2h-2zM-1 8h2v2h-2zM2 8h2v2h-2zM-4 12h2v2h-2zM-1 12h2v2h-2zM2 12h2v2h-2z', ink(x.c1)),
  },
  {
    id: 'controller',
    slot: 'held',
    name: 'Game controller',
    c1: '#7a55c7',
    c2: '#f2c12e',
    held: x => PL('M-18-4C-18-12 18-12 18-4L20 8C21 14 14 16 10 10H-10C-14 16-21 14-20 8Z', x.c1, ink(x.c1), 1.6) + F('M-13-6h3v-3h2v3h3v2h-3v3h-2v-3h-3z', ink(x.c1)) + EF(9, -6, 2, 2, x.c2) + EF(13, -2, 2, 2, '#e5483d'),
  },
  {
    id: 'balloon',
    slot: 'held',
    name: 'Balloon',
    c1: '#e5483d',
    c2: '#ffffff',
    held: x => L('M0 0C4-20-4-40 0-62', '#8a8590', 1.2) + E(0, -80, 14, 17, x.c1, 1.6) + F('M-2-63l2-3 2 3z', x.c1) + EF(-5, -86, 3, 5, x.c2, ' opacity=".55"'),
  },
  {
    id: 'brush',
    slot: 'held',
    name: 'Paintbrush',
    c1: '#e5483d',
    c2: '#3d6fe0',
    held: x => `<g transform="rotate(-30)">${PL('M-2.4-4H2.4V22H-2.4Z', x.c1, ink(x.c1), 1.4)}${PL('M-3-12H3V-4H-3Z', '#c9c4cf', '#6a6670', 1.2)}${PL('M-3-12C-3-20 0-26 0-26S3-20 3-12Z', x.c2, ink(x.c2), 1.2)}</g>`,
  },
  {
    id: 'wrench',
    slot: 'held',
    name: 'Wrench',
    c1: '#c9c4cf',
    c2: '#e5483d',
    held: x => `<g transform="rotate(-30)">${PL('M-3-14H3V20H-3Z', x.c1, ink(x.c1), 1.4)}${PL('M-8-26C-8-30-4-32-2-30V-20H2V-30C4-32 8-30 8-26 8-18 4-14 0-14S-8-18-8-26Z', x.c1, ink(x.c1), 1.4)}${PL('M-3.4 4H3.4V20H-3.4Z', x.c2, ink(x.c2), 1.2)}</g>`,
  },
  {
    id: 'mic',
    slot: 'held',
    name: 'Microphone',
    c1: '#26222b',
    c2: '#c9c4cf',
    held: x => `<g transform="rotate(-18)">${PL('M-3.6-8H3.6L2 20H-2Z', x.c1, ink(x.c1), 1.4)}${E(0, -15, 8, 8, x.c2, 1.6)}${L('M-6-15h12M0-22v14M-4-20l8 10M4-20l-8 10', ink(x.c2), 0.8)}</g>`,
  },
  {
    id: 'icecream',
    slot: 'held',
    name: 'Ice cream',
    c1: '#f7a6c4',
    c2: '#f4f1ec',
    held: x => PL('M-8-6H8L0 18Z', '#e9b26a', '#9a6a32', 1.4) + L('M-5-2l9 10M5-2l-9 10', '#9a6a32', 0.9) + E(0, -12, 9, 8, x.c2, 1.6) + E(0, -24, 7.6, 7, x.c1, 1.6) + E(0, -32, 2.4, 2.4, '#e5483d', 1),
  },
  {
    id: 'sign',
    slot: 'held',
    name: 'Hello sign',
    c1: '#fff6d6',
    c2: '#d95fa8',
    held: x => PL('M-2-10H2V20H-2Z', '#b9874f', '#7a5230', 1.2) + PL('M-22-40H22V-10H-22Z', x.c1, ink(x.c1), 1.6) + `<text x="0" y="-19" text-anchor="middle" font-size="15" font-weight="700" font-family="Fredoka, system-ui, sans-serif" fill="${x.c2}">hi!</text>`,
  },
  {
    id: 'flower',
    slot: 'held',
    name: 'Flower',
    c1: '#e5483d',
    c2: '#f2c12e',
    held: x => L('M0 16C2 0-2-10 0-22', '#4f9a4a', 2.4) + F('M0-4c6-6 10-2 8 2z', '#4f9a4a') + [0, 72, 144, 216, 288].map(a => E(Math.cos((a * Math.PI) / 180) * 5.4, -26 + Math.sin((a * Math.PI) / 180) * 5.4, 4.4, 4.4, x.c1, 1)).join('') + E(0, -26, 3, 3, x.c2, 1),
  },
  // ---------- badges ----------
  {
    id: 'conbadge',
    slot: 'badge',
    name: 'Con badge',
    c1: '#f4f1ec',
    c2: '#3d6fe0',
    torso: x => {
      const { B } = x,
        y = B.ch + 18,
        nm = (x.name || 'Friend').slice(0, 11);
      return (
        L(`M${B.cx - B.nk - 4} ${B.sh - 6}L${B.cx - 6} ${y - 6}M${B.cx + B.nk + 4} ${B.sh - 6}L${B.cx + 6} ${y - 6}`, x.c2, 2.4) +
        PL(`M${B.cx - 20} ${y - 6}H${B.cx + 20}V${y + 22}H${B.cx - 20}Z`, x.c1, ink(x.c1), 1.6) +
        F(`M${B.cx - 20} ${y - 6}H${B.cx + 20}V${y + 1}H${B.cx - 20}Z`, x.c2) +
        `<text x="${B.cx}" y="${y + 13}" text-anchor="middle" font-size="${Math.min(9, 70 / Math.max(5, nm.length))}" font-weight="700" font-family="Fredoka, system-ui, sans-serif" fill="#26222b">${esc(nm)}</text>`
      );
    },
  },
  {
    id: 'pins',
    slot: 'badge',
    name: 'Button pins',
    c1: '#f2c12e',
    c2: '#3d6fe0',
    torso: x => {
      const { B } = x;
      return E(B.cx - 20, B.ch + 2, 6, 6, x.c1, 1.4) + F(`M${B.cx - 22} ${B.ch}a1 1 0 1 0 .1 0M${B.cx - 17.6} ${B.ch}a1 1 0 1 0 .1 0`, '#26222b') + L(`M${B.cx - 23} ${B.ch + 4}q3 2.6 6 0`, '#26222b', 1) + E(B.cx - 26, B.ch + 16, 5.4, 5.4, x.c2, 1.4) + F(`M${B.cx - 26} ${B.ch + 12.6}l1.2 2.4 2.6.4-1.9 1.8.5 2.6-2.4-1.3-2.4 1.3.5-2.6-1.9-1.8 2.6-.4z`, '#ffffff');
    },
  },
  {
    id: 'pride',
    slot: 'badge',
    name: 'Rainbow heart pin',
    c1: '#e5483d',
    c2: '#7a55c7',
    torso: x => {
      const { B } = x,
        cx = B.cx - 22,
        cy = B.ch + 6,
        heart = `M${cx} ${cy + 9}C${cx - 11} ${cy + 1} ${cx - 8} ${cy - 8} ${cx} ${cy - 3}C${cx + 8} ${cy - 8} ${cx + 11} ${cy + 1} ${cx} ${cy + 9}Z`,
        id = `${x.k}pr`,
        bands = ['#e40303', '#ff8c00', '#ffed00', '#008026', '#004dff', '#750787'];
      return `<clipPath id="${id}"><path d="${heart}"/></clipPath><g clip-path="url(#${id})">${bands.map((c, i) => `<rect x="${cx - 12}" y="${cy - 8 + i * 3}" width="24" height="3.1" fill="${c}"/>`).join('')}</g><path d="${heart}" fill="none" stroke="#26222b" stroke-width="1.2"/>`;
    },
  },
];

function collar(x: Ctx) {
  const { B } = x,
    y = B.sh + 8;
  return PL(`M${B.cx - B.nk - 9} ${y - 10}Q${B.cx} ${y + 2} ${B.cx + B.nk + 9} ${y - 10}L${B.cx + B.nk + 9} ${y - 2}Q${B.cx} ${y + 10} ${B.cx - B.nk - 9} ${y - 2}Z`, x.c1, ink(x.c1), W);
}
/** A sock's foot, under the shoe; only paws and claws wear one. */
function sockFoot(x: Ctx) {
  return x.l.feet === 'paws' || x.l.feet === 'claws' ? foot(x.B, 'paws', x.l.colors, x.f1) : '';
}
/** A shoe on the right foot: high is how far up the ankle it comes, sole its thickness. */
function shoe(x: Ctx, high: number, sole: number, boot = false) {
  const { B } = x,
    fx = B.cx + B.lx,
    a = B.ank,
    top = B.an - 9 - high,
    so = B.so;
  return (
    PL(`M${n(fx - a - 6)} ${so - sole + 4}C${n(fx - a - 8)} ${top + 12} ${n(fx - a - 2)} ${top} ${fx} ${top}C${n(fx + a + 2)} ${top} ${n(fx + a + 8)} ${top + 12} ${n(fx + a + 6)} ${so - sole + 4}Z`, boot ? x.c1 : x.f1, x.line, W) +
    PL(`M${n(fx - a - 8)} ${so - sole + 2}H${n(fx + a + 8)}Q${n(fx + a + 9)} ${so + 3} ${n(fx + a + 6)} ${so + 3}H${n(fx - a - 6)}Q${n(fx - a - 9)} ${so + 3} ${n(fx - a - 8)} ${so - sole + 2}Z`, boot ? x.c2 : x.c2, ink(x.c2), 1.6) +
    (boot ? '' : L(`M${fx - 5} ${top + 7}h10M${fx - 5} ${top + 12}h10`, ink(x.c1), 1.4) + F(`M${n(fx - a - 4)} ${so - sole - 2}Q${fx} ${so - sole - 8} ${n(fx + a + 4)} ${so - sole - 2}V${so - sole + 2}H${n(fx - a - 4)}Z`, light(x.c1, 0.25)))
  );
}
const esc = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

export const itemById = (id: string) => ITEMS.find(i => i.id === id);
