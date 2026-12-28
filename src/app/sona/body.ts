// The body from the neck down, in the doll's 300 by 460 frame with the middle at x = 150: torso, legs,
// feet, arms, hands, tail, wings and the fur markings on them. Clothes are drawn to the same measurements,
// so everything fits every build.
import type { Build, Colors, Digits, Look, Pose, TailKind } from './model';
import { ink, mix, shade } from './colour';
import { E, EF, F, L, P, blob, cont, mirror, n, sym, through, thick, type Knots } from './geo';

const LW = 2;

/** Measurements of the body for one build. Heights are fixed; widths change with the build. */
export interface Body {
  cx: number;
  /** Shoulder line, chest, waist, hips, crotch, knee, ankle and sole heights. */
  sh: number;
  ch: number;
  wa: number;
  hip: number;
  cr: number;
  kn: number;
  an: number;
  so: number;
  /** Half-widths: shoulders, waist, hips, arm, thigh, ankle, neck. */
  sw: number;
  ww: number;
  hw: number;
  aw: number;
  th: number;
  ank: number;
  nk: number;
  /** How far each leg's middle is from the body's middle. */
  lx: number;
  /** Upper arm and forearm lengths, and the hand's radius. */
  U: number;
  Fa: number;
  hr: number;
  /** The right side of the torso, and the right leg's outer and inner edges, top to bottom. */
  side: Knots;
  legOut: Knots;
  legIn: Knots;
}

const BUILDS: Record<Build, { sw: number; ww: number; hw: number; aw: number; th: number; ank: number; nk: number }> = {
  slim: { sw: 33, ww: 25, hw: 31, aw: 8.5, th: 14, ank: 9, nk: 11 },
  average: { sw: 38, ww: 31, hw: 36, aw: 10, th: 16.5, ank: 10, nk: 13 },
  chunky: { sw: 44, ww: 43, hw: 45, aw: 12, th: 20, ank: 12, nk: 15 },
};

/** The body's measurements for a build. */
export function body(build: Build): Body {
  const b = BUILDS[build],
    cx = 150,
    sh = 188,
    ch = 212,
    wa = 244,
    hip = 272,
    cr = 294,
    kn = 350,
    an = 400,
    so = 418,
    lx = b.hw * 0.52;
  return {
    cx,
    sh,
    ch,
    wa,
    hip,
    cr,
    kn,
    an,
    so,
    ...b,
    lx,
    U: 50,
    Fa: 44,
    hr: b.aw * 1.2,
    side: [
      [cx + b.sw, sh + 10],
      [cx + b.sw * 0.6 + b.ww * 0.4 + 1, ch + 12],
      [cx + b.ww, wa],
      [cx + b.hw, hip],
      [cx + b.hw, cr + 2],
    ],
    legOut: [
      [cx + b.hw, hip],
      [cx + lx + b.th, kn - 30],
      [cx + lx + b.th * 0.82, kn],
      [cx + lx + b.ank * 1.06, an - 18],
      [cx + lx + b.ank, an],
    ],
    legIn: [
      [cx + 3, cr],
      [cx + lx - b.th * 0.9, kn - 26],
      [cx + lx - b.th * 0.76, kn],
      [cx + lx - b.ank * 1.06, an - 18],
      [cx + lx - b.ank, an],
    ],
  };
}

/** The torso outline, grown outward by g, from the neckline at depth `neck` down to height `to`. */
export function torsoPath(B: Body, g = 0, to = B.cr + 6, neck = 0, collar = 0): string {
  const { cx, sh, sw, nk } = B,
    end = Math.min(to, B.cr + 2),
    k = through(cutSide(B, g, end)).map(s => s as number[]);
  const segs: number[][] = [
    [cx + nk + 5 + collar, sh - 8 - g],
    [cx + sw - 6 + g, sh - 8 - g, cx + sw + g, sh - 2, cx + sw + g, sh + 10],
    ...k,
    to >= B.cr ? [cx + B.hw * 0.55 + g, B.cr + 8 + g, cx + 8, B.cr + 6 + g, cx, B.cr + 6 + g] : [cx, to],
  ];
  return sym([cx, sh - 8 - g + neck], segs, cx);
}
/** The side of the torso from the shoulder down to height `to`, pushed out by g. */
export function cutSide(B: Body, g: number, to: number): Knots {
  const k: Knots = [];
  for (const p of B.side) if (p[1] < to - 2) k.push([p[0] + g, p[1]]);
  const last = B.side.find(p => p[1] >= to);
  if (last) {
    const prev = B.side[B.side.indexOf(last) - 1],
      t = (to - prev[1]) / (last[1] - prev[1]);
    k.push([prev[0] + (last[0] - prev[0]) * t + g, to]);
  }
  return k;
}

/** The right leg's outline from height y0 down to y1, pushed out by g. */
export function legPath(B: Body, g = 0, y0 = B.hip, y1 = B.an): string {
  const o = trimmed(B.legOut, y0, y1, g, 1),
    i = trimmed(B.legIn, Math.max(y0, B.cr), y1, g, -1).reverse();
  return `M${n(o[0][0])} ${n(o[0][1])}${cont(o)}L${n(i[0][0])} ${n(i[0][1])}${cont(i)}Z`;
}
function trimmed(k: Knots, y0: number, y1: number, g: number, dir: number): Knots {
  const out: Knots = [];
  const at = (y: number) => {
    for (let j = 0; j < k.length - 1; j++)
      if (y >= k[j][1] && y <= k[j + 1][1]) {
        const t = (y - k[j][1]) / (k[j + 1][1] - k[j][1] || 1);
        return k[j][0] + (k[j + 1][0] - k[j][0]) * t;
      }
    return y < k[0][1] ? k[0][0] : k[k.length - 1][0];
  };
  out.push([at(y0) + dir * g, y0]);
  for (const p of k) if (p[1] > y0 + 2 && p[1] < y1 - 2) out.push([p[0] + dir * g, p[1]]);
  out.push([at(y1) + dir * g, y1]);
  return out;
}

// ---------- feet and hands ----------
/** The right foot, ending at the sole. */
export function foot(B: Body, d: Digits, c: Colors, fill = c.fur): string {
  const fx = B.cx + B.lx,
    { an, so, ank: a } = B;
  const paw = P(
    `M${fx - a - 5} ${so}C${fx - a - 7} ${an + 2} ${fx - a + 2} ${an - 7} ${fx} ${an - 7}C${fx + a - 2} ${an - 7} ${fx + a + 7} ${an + 2} ${fx + a + 5} ${so}Q${fx} ${so + 3} ${fx - a - 5} ${so}Z`,
    fill,
    LW,
  );
  const toes = L(`M${fx - 4} ${so - 1}v-6M${fx + 4} ${so - 1}v-6`, ink(fill), 1.5);
  switch (d) {
    case 'paws':
      return paw + toes;
    case 'claws':
      return paw + toes + F(`M${fx - 9} ${so}l2 4 2-4zM${fx - 1} ${so + 1}l1.6 4.4 1.6-4.4zM${fx + 6} ${so}l2 4 2-4z`, c.horn);
    case 'hooves':
      return P(`M${fx - a - 1} ${an - 4}L${fx + a + 1} ${an - 4}L${fx + a + 4} ${so + 1}Q${fx} ${so + 3} ${fx - a - 4} ${so + 1}Z`, c.horn, LW);
    case 'talons':
      return (
        thick(`M${fx} ${an - 4}L${fx - 12} ${so + 1}M${fx} ${an - 4}L${fx} ${so + 3}M${fx} ${an - 4}L${fx + 12} ${so + 1}`, c.horn, 6, 1.6) +
        F(`M${fx - 15} ${so}l-2 4 4-1zM${fx - 1.6} ${so + 3}l1.6 4 1.6-4zM${fx + 15} ${so}l2 4-4-1z`, ink(c.horn))
      );
  }
}

/** A hand at the end of the forearm, in the forearm's frame. */
export function hand(B: Body, d: Digits, c: Colors, fill = c.fur): string {
  const { Fa, hr } = B,
    cy = Fa + hr * 0.45;
  const mitt = E(0, cy, hr, hr * 1.05, fill, LW) + L(`M${n(-hr * 0.35)} ${n(cy + hr * 0.95)}v${n(-hr * 0.5)}M${n(hr * 0.35)} ${n(cy + hr * 0.95)}v${n(-hr * 0.5)}`, ink(fill), 1.4);
  switch (d) {
    case 'paws':
      return mitt;
    case 'claws':
      return mitt + F(`M${n(-hr * 0.6)} ${n(cy + hr * 0.9)}l1.4 4 1.4-4zM-1.4 ${n(cy + hr)}l1.4 4.4 1.4-4.4zM${n(hr * 0.6 - 2.8)} ${n(cy + hr * 0.9)}l1.4 4 1.4-4z`, c.horn);
    case 'hooves':
      return (
        E(0, cy, hr, hr * 1.05, fill, LW) +
        P(`M${n(-hr)} ${n(cy + hr * 0.15)}Q0 ${n(cy - hr * 0.1)} ${n(hr)} ${n(cy + hr * 0.15)}L${n(hr * 0.86)} ${n(cy + hr * 1.1)}Q0 ${n(cy + hr * 1.4)} ${n(-hr * 0.86)} ${n(cy + hr * 1.1)}Z`, c.horn, LW)
      );
    case 'talons':
      return (
        thick(`M0 ${Fa}L${n(-hr * 0.7)} ${n(Fa + hr * 1.6)}M0 ${Fa}L0 ${n(Fa + hr * 1.85)}M0 ${Fa}L${n(hr * 0.7)} ${n(Fa + hr * 1.6)}`, c.horn, hr * 0.55, 1.4) +
        F(`M${n(-hr * 0.7 - 2)} ${n(Fa + hr * 1.6)}l2 4 2-4zM-2 ${n(Fa + hr * 1.85)}l2 4 2-4zM${n(hr * 0.7 - 2)} ${n(Fa + hr * 1.6)}l2 4 2-4z`, ink(c.horn))
      );
  }
}

// ---------- arms ----------
/** Upper arm and forearm angles, in degrees, for the right arm (on the viewer's right). */
export function armAngles(p: Pose, m: number): [number, number] {
  const right = m > 0;
  switch (p) {
    case 'stand':
      return [-m * 10, m * 6];
    case 'wave':
      return right ? [-m * 122, -m * 36] : [-m * 10, m * 6];
    case 'cheer':
      return [-m * 152, -m * 8];
    case 'hips':
      return [-m * 40, m * 80];
  }
}

/** One arm, with what's worn on it. The pieces are in the arm's own frames: upper arm from the shoulder
 *  down, forearm from the elbow down. held is drawn upright in the hand. */
export function arm(
  B: Body,
  l: Look,
  m: number,
  worn: { upper: string; fore: string; hand: string; held: string },
): string {
  const c = l.colors,
    socks = l.marks.includes('socks'),
    [a1, a2] = armAngles(l.pose, m),
    { aw, U, Fa, hr } = B,
    jx = B.cx + m * (B.sw - 8),
    jy = B.sh + 8,
    lower = socks ? c.fur3 : c.fur,
    stripes = l.marks.includes('stripes') ? F(`M${-aw - 1} 14L${n(-aw * 0.1)} 17 ${-aw - 1} 21ZM${aw + 1} 30L${n(aw * 0.1)} 33 ${aw + 1} 37Z`, c.fur2) : '',
    foreStripes = l.marks.includes('stripes') && !socks ? F(`M${-aw} 12L${n(-aw * 0.15)} 15 ${-aw} 19ZM${aw} 24L${n(aw * 0.15)} 27 ${aw} 31Z`, c.fur2) : '',
    spots =
      (l.marks.includes('spots') || l.marks.includes('rosettes') ? EF(-2, 20, 2.6, 2.2, c.fur2) + EF(3, 36, 2, 1.8, c.fur2) : '') +
      (l.marks.includes('blotches') ? F(blob(-1, 24, aw * 0.62, 6, 2), c.fur2) + F(blob(-1, 24, aw * 0.22, 2, 11), c.fur3) : '') +
      (l.marks.includes('saddles') ? F(blob(0, 22, aw * 0.88, 4, 3) + blob(0, 40, aw * 0.88, 4, 6), c.fur2) : '');
  const upper = P(`M${-aw} -2C${-aw} ${n(-aw * 1.3)} ${aw} ${n(-aw * 1.3)} ${aw} -2L${n(aw * 0.92)} ${U}L${n(-aw * 0.92)} ${U}Z`, c.fur, LW);
  // the forearm's rounded top is filled but not outlined, so the elbow doesn't show a seam
  const fore =
    F(`M${n(-aw * 0.92)} 0C${n(-aw * 0.92)} ${n(-aw * 0.95)} ${n(aw * 0.92)} ${n(-aw * 0.95)} ${n(aw * 0.92)} 0L${n(aw * 0.82)} ${Fa}L${n(-aw * 0.82)} ${Fa}Z`, lower) +
    L(`M${n(-aw * 0.92)} 0L${n(-aw * 0.82)} ${Fa}M${n(aw * 0.92)} 0L${n(aw * 0.82)} ${Fa}`, ink(lower), LW);
  const upright = `<g transform="translate(0 ${n(Fa + hr * 0.45)}) rotate(${-(a1 + a2)}) scale(1.6)">${worn.held}</g>`;
  return `<g transform="translate(${n(jx)} ${jy}) rotate(${a1})">${upper}${stripes}${spots}${worn.upper}<g transform="translate(0 ${U}) rotate(${a2})">${fore}${foreStripes}${worn.fore}${upright}${hand(B, l.hands, c, lower)}${worn.hand}</g></g>`;
}

// ---------- the torso, legs and their markings ----------
export function legs(B: Body, l: Look, k: string): string {
  const c = l.colors,
    has = (m: string) => l.marks.includes(m as any),
    leg = legPath(B),
    low = has('socks') ? `<clipPath id="${k}lg"><rect x="0" y="${B.kn + 8}" width="300" height="200"/></clipPath><path d="${leg}" fill="${c.fur3}" clip-path="url(#${k}lg)"/>` : '',
    st = has('stripes') ? F(`M${n(B.cx + B.lx + B.th + 1)} ${B.kn - 34}l-12 4 12 4zM${n(B.cx + B.lx + B.th * 0.82 + 1)} ${B.kn - 4}l-11 4 11 4zM${n(B.cx + B.lx - B.th * 0.9)} ${B.kn - 20}l10 3-10 4z`, c.fur2) : '',
    sp = has('spots') || has('rosettes') ? EF(B.cx + B.lx + 4, B.kn - 30, 3, 2.4, c.fur2) + EF(B.cx + B.lx - 5, B.kn - 6, 2.4, 2, c.fur2) : '',
    bl = has('blotches')
      ? [B.kn - 34, B.kn + 16].map((y, i) => F(blob(B.cx + B.lx + (i ? -1 : 2), y, B.th * 0.62, 7, i + 4), c.fur2) + F(blob(B.cx + B.lx, y, B.th * 0.2, 2.4, i + 14), c.fur3)).join('')
      : '',
    sa = has('saddles') ? F([B.kn - 40, B.kn - 8, B.kn + 26].map((y, i) => blob(B.cx + B.lx, y, B.th * (0.9 - i * 0.12), 4.5, i + 7)).join(''), c.fur2) : '',
    one = P(leg, c.fur, LW) + low + st + sp + bl + sa + foot(B, l.feet, c, has('socks') ? c.fur3 : c.fur);
  return one + mirror(one, B.cx);
}

export function torso(B: Body, l: Look, k: string): string {
  const c = l.colors,
    has = (m: string) => l.marks.includes(m as any),
    { cx, sh, ch, wa, hip, cr, ww } = B,
    path = torsoPath(B),
    mk: string[] = [];
  if (has('belly') || has('skunk'))
    mk.push(F(`M${cx} ${ch - 16}C${n(cx + ww * 0.95)} ${ch - 12} ${n(cx + ww)} ${hip - 6} ${cx} ${cr + 8}C${n(cx - ww)} ${hip - 6} ${n(cx - ww * 0.95)} ${ch - 12} ${cx} ${ch - 16}Z`, has('skunk') && !has('belly') ? c.fur : c.belly));
  if (has('scales'))
    mk.push(L([0, 1, 2, 3, 4].map(i => `M${n(cx - ww * 0.7)} ${ch + i * 15}q${n(ww * 0.7)} 6 ${n(ww * 1.4)} 0`).join(''), shade(c.belly, 0.22), 1.6));
  if (has('stripes')) {
    const w = [ch, ch + 22, wa, wa + 22].map(y => `M${n(B.cx + B.sw + 6)} ${y - 4}L${n(B.cx + ww * 0.42)} ${y + 2}L${n(B.cx + B.sw + 6)} ${y + 6}Z`).join('');
    mk.push(F(w, c.fur2) + mirror(F(w, c.fur2), cx));
  }
  if (has('spots'))
    mk.push(F([[-26, 214], [24, 206], [30, 246], [-30, 256], [14, 270], [-12, 230]].map(([x, y]) => `M${cx + x} ${y}a3.4 2.8 0 1 0 .1 0z`).join(''), c.fur2));
  if (has('rosettes'))
    mk.push(
      [[-26, 214], [24, 206], [30, 246], [-30, 256], [14, 272]]
        .map(([x, y]) => `<circle cx="${cx + x}" cy="${y}" r="4.6" fill="none" stroke="${c.fur2}" stroke-width="2.6"/>`)
        .join(''),
    );
  if (has('blotches'))
    mk.push(
      [[-1, ch - 4, 1], [1, ch + 8, 2], [-1, wa + 6, 3], [1, wa + 20, 4], [-1, hip + 4, 5]]
        .map(([sd, y, s]) => {
          const x = cx + sd * (ww * 0.92);
          return F(blob(x, y, 11, 8, s), c.fur2) + F(blob(x, y, 4, 3, s + 9), c.fur3);
        })
        .join(''),
    );
  if (has('saddles')) {
    const w = [sh + 16, wa - 4, hip + 8].map((y, i) => blob(cx + B.sw + 2, y, 16, 7, i + 1, 0.15)).join('');
    mk.push(F(w, c.fur2) + mirror(F(w, c.fur2), cx));
  }
  if (has('calico')) mk.push(F(`M${cx - 40} ${sh}C${cx - 20} ${sh - 4} ${cx - 6} ${ch + 10} ${cx - 16} ${wa}C${cx - 30} ${wa + 10} ${cx - 44} ${ch + 20} ${cx - 40} ${sh}ZM${cx + 20} ${wa + 8}C${cx + 36} ${wa} ${cx + 48} ${hip} ${cx + 30} ${hip + 14}C${cx + 18} ${hip + 10} ${cx + 12} ${wa + 18} ${cx + 20} ${wa + 8}Z`, c.fur2));
  const chest = l.chest
    ? P(`M${cx - 22} ${sh - 8}L${cx + 22} ${sh - 8}L${cx + 18} ${sh + 12}L${cx + 11} ${sh + 6}L${cx + 7} ${sh + 20}L${cx} ${sh + 11}L${cx - 7} ${sh + 21}L${cx - 11} ${sh + 7}L${cx - 18} ${sh + 14}Z`, c.belly, 1.6)
    : '';
  return (
    P(`M${cx - B.nk} ${sh - 34}H${cx + B.nk}V${sh}H${cx - B.nk}Z`, c.fur, LW) +
    P(path, c.fur, LW) +
    (mk.length ? `<clipPath id="${k}to"><path d="${path}"/></clipPath><g clip-path="url(#${k}to)">${mk.join('')}</g>` : '') +
    chest
  );
}

// ---------- tail and wings ----------
interface TailArt {
  d: string;
  /** A region of the tail's frame that is its tip. */
  tip?: string;
  stroke?: number;
  fill?: 'hair' | 'inner' | 'belly';
}
const TAILS: Record<Exclude<TailKind, 'none'>, TailArt> = {
  fox: { d: 'M-8 4C10 6 40-10 52-40 62-66 52-92 30-104 38-84 34-66 20-54 10-44-4-26-12-8Z', tip: 'M-20-70H100V-130H-20Z' },
  wolf: { d: 'M-8 4C16 12 44 4 60-16 72-32 74-50 66-62 60-46 48-36 34-30 20-24-2-18-12-8Z', tip: 'M52-90H110V-10H52Z' },
  curl: { d: 'M0 0C18-6 34-26 30-46 26-62 8-62 6-48 4-38 16-34 22-40', stroke: 14 },
  cat: { d: 'M0 0C20 4 36-10 38-34 40-58 56-66 62-56', stroke: 8 },
  lion: { d: 'M0 0C20 4 36-10 38-34 40-58 56-66 62-56', stroke: 7 },
  bunny: { d: 'M-8-4a12 12 0 1 0 24 0a12 12 0 1 0-24 0Z', fill: 'belly' },
  horse: { d: 'M-6 0C14 0 30 16 34 46 36 70 30 92 22 104 18 86 14 70 6 56 0 46-6 30-8 14Z', fill: 'hair' },
  dragon: { d: 'M-10 6C20 14 50 6 70-18 80-30 88-46 92-60 80-50 70-40 56-32 36-20 10-12-12-12Z' },
  lizard: { d: 'M-10 6C20 14 50 6 70-18 80-30 88-46 92-60 80-50 70-40 56-32 36-20 10-12-12-12Z' },
  shark: { d: 'M-8 6C20 10 44 0 58-16L52-24C40-14 20-10-10-10Z' },
  skunk: { d: 'M-6 6C20 4 44-20 50-60 54-96 40-130 10-140 22-118 22-96 12-80 4-68-2-40-10-10Z' },
  ringed: { d: 'M-8 4C12 8 38-4 50-30 60-54 54-80 38-96 40-76 34-60 22-50 10-40-4-24-12-8Z', tip: 'M-20-80H100V-130H-20Z' },
  squirrel: { d: 'M-6 4C16 4 30-20 26-50 22-80 40-104 66-100 80-98 86-84 78-74 70-84 54-84 50-68 46-50 48-24 30-6 20 4 6 8-8 6Z' },
  deer: { d: 'M-4 0C0-10 10-22 16-22 22-20 20-8 12 2Z' },
  bird: { d: '' },
  kangaroo: { d: 'M-10-4C10 10 30 40 46 80 50 92 54 110 60 124 48 118 36 100 26 84 12 60-4 30-14 6Z' },
  mouse: { d: 'M0 0C20 10 40 30 44 60 48 86 66 96 80 88', stroke: 4, fill: 'inner' },
  otter: { d: 'M-10 6C10 20 30 40 40 70 44 82 46 96 44 104 36 92 30 80 20 66 8 50-6 32-14 14Z' },
  // a snake's tail on a body with legs: down behind the leg to the ground, then off to the side
  snake: { d: 'M-12-2C-6 40 4 90 22 118 36 138 70 146 98 136 112 130 116 118 106 117 96 126 74 130 56 122 36 112 24 80 16 40L12 2Z' },
};

export function tail(B: Body, l: Look, k: string): string {
  if (l.tail === 'none') return '';
  const c = l.colors,
    has = (m: string) => l.marks.includes(m as any),
    t = TAILS[l.tail],
    base = t.fill === 'hair' ? `url(#${k}g)` : t.fill === 'inner' ? c.inner : t.fill === 'belly' ? c.belly : c.fur,
    tipCol = has('tailtip') ? c.fur3 : l.tail === 'fox' ? c.belly : l.tail === 'ringed' ? c.fur2 : has('tips') && l.tail === 'wolf' ? c.fur3 : '',
    at = `translate(${n(B.cx + B.hw * 0.62)} ${B.hip + 2})`,
    id = `${k}tl`;
  let art = '';
  if (l.tail === 'bird') {
    const feather = (r: number, col: string) =>
      `<g transform="rotate(${r})">${P('M0 0C7 12 9 34 4 56 0 60-4 56-5 50-7 30-6 12 0 0Z', col, LW)}${L('M0 4V52', ink(col), 1.2)}</g>`;
    art = feather(-58, c.wing) + feather(-34, c.fur2) + feather(-10, c.wing);
  } else if (t.stroke) {
    const w = l.tail === 'cat' || l.tail === 'lion' ? t.stroke * (B.aw / 10) : t.stroke;
    art =
      thick(t.d, base, w, LW) +
      (has('rings') ? `<path d="${t.d}" fill="none" stroke="${c.fur2}" stroke-width="${n(w)}" pathLength="100" stroke-dasharray="7 9" stroke-dashoffset="-20"/>` : '') +
      (tipCol || (has('tailtip') && l.tail !== 'lion')
        ? `<path d="${t.d}" fill="none" stroke="${tipCol || c.fur3}" stroke-width="${n(w)}" stroke-linecap="round" pathLength="100" stroke-dasharray="16 100" stroke-dashoffset="-84"/>`
        : '') +
      (l.tail === 'lion' ? `<g transform="translate(62 -56) rotate(-30)">${P('M0-4C8-14 20-10 20 0 20 10 8 14 0 4-4 2-4-2 0-4Z', `url(#${k}g)`, LW)}</g>` : '');
  } else {
    art = P(t.d, base, LW);
    const inner: string[] = [];
    if (t.tip && tipCol) inner.push(`<path d="${t.tip}" fill="${tipCol}"/>`);
    if (l.tail === 'ringed' || (has('rings') && !t.stroke && l.tail !== 'skunk'))
      inner.push(L('M0-22L44 8M8-42L64-12M18-62L74-40M28-84L80-64M-20 0L20 26', c.fur2, 9));
    if (l.tail === 'skunk')
      inner.push(F('M6-2C24-20 36-48 38-76 40-102 32-122 18-134 26-110 22-90 16-74 10-56 4-30 0-8Z', c.fur2));
    if (l.tail === 'snake') {
      inner.push(F('M3 0C9 40 19 84 35 108 47 124 70 131 94 127 74 134 54 129 40 119 22 97 7 50-3 4Z', c.belly));
      if (has('stripes') || has('rings')) inner.push(L('M-14 30H30M-8 66H40M8 100L40 92M44 112L52 146M78 120L80 150', c.fur2, 6));
      if (has('spots')) inner.push(F('M8 26a4 3 0 1 0 .1 0zM16 74a4 3 0 1 0 .1 0zM40 108a4 3 0 1 0 .1 0zM74 124a3.4 2.6 0 1 0 .1 0z', c.fur2));
      const along: [number, number, number, number][] = [[2, 20, 1.45, 11], [9, 56, 1.4, 10], [24, 92, 1.1, 9], [48, 116, 0.6, 8], [80, 126, 0.15, 6]];
      if (has('blotches'))
        inner.push(along.map(([x, y, a, r], i) => F(blob(x, y, r, r * 0.7, i + 3, a), c.fur2) + F(blob(x, y, r * 0.35, r * 0.25, i + 12, a), c.fur3)).join(''));
      if (has('saddles'))
        inner.push(along.map(([x, y, a, r], i) => F(blob(x, y, 5, r * 1.6, i + 5, a), i > 2 && has('tailtip') ? c.fur3 : c.fur2)).join(''));
    }
    if (l.tail === 'deer') inner.push(F('M-4 0C0-6 8-14 14-16 12-6 8 0 4 4Z', c.belly));
    if (l.tail === 'dragon' || l.tail === 'lizard' || l.tail === 'kangaroo' || l.tail === 'otter' || l.tail === 'shark')
      inner.push(F(l.tail === 'kangaroo' || l.tail === 'otter' ? 'M-6 8C12 24 28 46 38 76L44 104C46 96 44 82 40 70 30 40 10 20-10 6Z' : 'M-8 2C20 9 48 2 66-18L62-22C46-6 20 0-8-4Z', c.belly));
    if (inner.length) art += `<clipPath id="${id}"><path d="${t.d}"/></clipPath><g clip-path="url(#${id})">${inner.join('')}</g><path d="${t.d}" fill="none" stroke="${ink(c.fur)}" stroke-width="${LW}" stroke-linejoin="round"/>`;
    if (l.tail === 'dragon' || (l.spines && l.tail === 'lizard'))
      art += [
        [14, -15],
        [30, -21],
        [46, -28],
        [62, -38],
        [76, -49],
      ]
        .map(([x, y]) => P(`M${x - 5} ${y + 1}L${x - 2} ${y - 9}L${x + 4} ${y - 1}Z`, c.fur2, 1.4))
        .join('');
    if (l.tail === 'shark') art += P('M54-20C62-40 70-52 82-60 78-44 74-30 70-20 80-14 88-4 92 6 78 2 66-6 54-14Z', c.fur, LW);
  }
  return `<g transform="${at}">${art}</g>`;
}

export function wings(B: Body, l: Look): string {
  if (l.wings === 'none') return '';
  const c = l.colors,
    col = c.wing,
    at = `translate(${n(B.cx + B.sw - 14)} ${B.sh + 4})`;
  let one: string;
  if (l.wings === 'feather')
    one =
      P('M0 8C24-30 66-62 110-62 104-46 108-34 102-22 110-14 112 0 104 8 110 16 108 30 98 34 100 46 94 56 84 58 82 70 70 74 64 66 50 56 30 44 4 30L0 24Z', col, LW) +
      L('M30 12L100-46M26 26L104-10M24 38L98 22M30 48L86 52', shade(col, 0.25), 1.4) +
      F('M8 18C30-14 60-36 96-44 70-30 40-10 14 22Z', mix(col, '#ffffff', 0.22));
  else
    one =
      P('M0 6L52-58 112-46C104-28 104-10 112 8 98 0 88 8 84 24 72 14 62 22 58 38 46 26 26 24 0 28Z', col, LW) +
      L('M2 10L52-58M52-58L106-30M52-58L86 18M52-58L60 32', shade(col, 0.35), 2.2);
  return mirror(`<g transform="${at}">${one}</g>`, B.cx) + `<g transform="${at}">${one}</g>`;
}

/** The soft shadow on the ground. */
export const shadow = (B: Body) => EF(B.cx, B.so + 2, B.hw * 1.5 + 14, 7, '#000000', ' opacity=".16"');


// ---------- a serpent's coil, in place of legs ----------
type Pt = [number, number];
/** Points along a cubic curve. */
function bez(p0: Pt, p1: Pt, p2: Pt, p3: Pt, steps = 18): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps,
      u = 1 - t;
    out.push([
      u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
      u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
    ]);
  }
  return out;
}
/** The outline of a tube along a line of points, its width going from w0 to w1, with a round end. */
function tube(c: Pt[], w0: number, w1: number): string {
  const L2: Pt[] = [],
    R: Pt[] = [];
  c.forEach((p, i) => {
    const a = c[Math.max(0, i - 1)],
      b = c[Math.min(c.length - 1, i + 1)],
      dx = b[0] - a[0],
      dy = b[1] - a[1],
      len = Math.hypot(dx, dy) || 1,
      w = (w0 + (w1 - w0) * (i / (c.length - 1))) / 2;
    L2.push([p[0] - (dy / len) * w, p[1] + (dx / len) * w]);
    R.push([p[0] + (dy / len) * w, p[1] - (dx / len) * w]);
  });
  const end = L2[L2.length - 1],
    r = Math.max(0.5, w1 / 2),
    line = (k: Pt[]) => k.map(p => `${n(p[0])} ${n(p[1])}`).join('L');
  return `M${line(L2)}A${n(r)} ${n(r)} 0 0 0 ${n(R[R.length - 1][0])} ${n(R[R.length - 1][1])}L${line(R.reverse())}Z`;
}
/** Bands across a tube, every `gap` along it, as short lines the tube's width. */
function bands(c: Pt[], w0: number, w1: number, every: number): string {
  let d = '';
  for (let i = every; i < c.length - 2; i += every) {
    const a = c[i - 1],
      b = c[i + 1],
      len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
      w = (w0 + (w1 - w0) * (i / (c.length - 1))) / 2 + 2,
      nx = -(b[1] - a[1]) / len,
      ny = (b[0] - a[0]) / len;
    d += `M${n(c[i][0] - nx * w)} ${n(c[i][1] - ny * w)}L${n(c[i][0] + nx * w)} ${n(c[i][1] + ny * w)}`;
  }
  return d;
}

/**
 * A naga's or lamia's lower body: the tail comes down from the hips, lies in a loop on the ground and
 * ends in a curled tip at the front. Three parts, drawn in depth order: the back of the loop, the part
 * coming down from the hips, and the front of the loop with the tip.
 */
export function coil(B: Body, l: Look, k: string): string {
  const c = l.colors,
    has = (m: string) => l.marks.includes(m as any),
    { cx, hip, hw } = B,
    W = hw * 2,
    rx = 78 + hw * 0.4,
    gy = 398,
    down = bez([cx, hip - 12], [cx, hip + 84], [cx + rx * 0.3, gy + 6], [cx + rx, gy]),
    back = bez([cx + rx, gy], [cx + rx, gy - 26], [cx - rx, gy - 26], [cx - rx, gy]),
    front = [...bez([cx - rx, gy], [cx - rx, gy + 26], [cx + rx * 0.2, gy + 30], [cx + rx * 0.7, gy + 16]), ...bez([cx + rx * 0.7, gy + 16], [cx + rx * 1.1, gy + 6], [cx + rx * 1.12, gy - 22], [cx + rx * 0.92, gy - 26], 10).slice(1)],
    wDown: [number, number] = [W, W * 0.66],
    wBack: [number, number] = [W * 0.66, W * 0.58],
    wFront: [number, number] = [W * 0.58, 4];
  const part = (pts: Pt[], w: [number, number], id: string, belly: boolean) => {
    const out = tube(pts, w[0], w[1]),
      mk: string[] = [];
    if (belly) {
      // the belly faces us where the body comes down: a pale band with the wide scales across it
      const mid = tube(pts, w[0] * 0.5, w[1] * 0.4);
      mk.push(F(mid, c.belly));
      mk.push(`<clipPath id="${k}${id}b"><path d="${mid}"/></clipPath><path d="${bands(pts, w[0] * 0.5, w[1] * 0.4, 2)}" stroke="${shade(c.belly, 0.25)}" stroke-width="1.4" clip-path="url(#${k}${id}b)"/>`);
    }
    if (has('stripes') || has('rings')) mk.push(L(bands(pts, w[0], w[1], 4), c.fur2, 7));
    if (has('spots') || has('rosettes') || has('calico'))
      mk.push(F(pts.filter((_, i) => i % 3 === 1 && i < pts.length - 3).map(([x, y], i) => `M${n(x + (i % 2 ? 6 : -7))} ${n(y + (belly ? 0 : -4))}a${4.4} 3.4 0 1 0 .1 0z`).join(''), c.fur2));
    if (has('scales')) mk.push(L(bands(pts, w[0] * 0.8, w[1] * 0.8, 1), shade(c.fur, 0.2), 1, ' opacity=".5"'));
    // the last third of the tip, for a tail tip (a red-tailed boa's): plain, or the saddles turn its colour
    const tipFrom = id === 'cf' ? Math.floor(pts.length * (has('saddles') ? 0.45 : 0.62)) : Infinity;
    if (has('tailtip') && !has('saddles') && id === 'cf') mk.push(F(tube(pts.slice(tipFrom), w[0] + (w[1] - w[0]) * (tipFrom / (pts.length - 1)) + 4, w[1] + 4), c.fur3));
    const at = (every: number, start: number) => {
      const o: { x: number; y: number; w: number; a: number; i: number }[] = [];
      for (let i = start; i < pts.length - 2; i += every) {
        const p = pts[i - 1] || pts[i],
          q = pts[i + 1];
        o.push({ x: pts[i][0], y: pts[i][1], w: w[0] + (w[1] - w[0]) * (i / (pts.length - 1)), a: Math.atan2(q[1] - p[1], q[0] - p[0]), i });
      }
      return o;
    };
    if (has('blotches'))
      mk.push(
        at(4, 2)
          .map(({ x, y, w: ww, a, i }) => {
            const sx = x + Math.cos(a + 1.57) * ww * (i % 8 < 4 ? 0.18 : -0.18),
              sy = y + Math.sin(a + 1.57) * ww * (i % 8 < 4 ? 0.18 : -0.18);
            return F(blob(sx, sy, Math.min(14, ww * 0.42), ww * 0.26, i + id.length, a), c.fur2) + F(blob(sx, sy, ww * 0.14, ww * 0.09, i + 17, a), c.fur3);
          })
          .join(''),
      );
    if (has('saddles'))
      mk.push(
        at(4, 3)
          .map(({ x, y, w: ww, a, i }) => {
            const col = i >= tipFrom && has('tailtip') ? c.fur3 : c.fur2;
            return F(blob(x, y, Math.max(3.5, ww * 0.27), ww * 0.62, i + 3, a), col) + F(blob(x, y, ww * 0.1, ww * 0.24, i + 21, a), mix(col, c.fur, 0.55));
          })
          .join(''),
      );
    return P(out, c.fur, LW) + `<clipPath id="${k}${id}"><path d="${out}"/></clipPath><g clip-path="url(#${k}${id})">${mk.join('')}</g><path d="${out}" fill="none" stroke="${ink(c.fur)}" stroke-width="${LW}" stroke-linejoin="round"/>`;
  };
  return `<g class="coil">${part(back, wBack, 'cb', false)}${part(down, wDown, 'cd', true)}${part(front, wFront, 'cf', false)}</g>`;
}
/** The coil's shadow on the ground, wider than a pair of feet's. */
export const coilShadow = (B: Body) => EF(B.cx + 6, 418, 96 + B.hw * 0.6, 14, '#000000', ' opacity=".16"');
