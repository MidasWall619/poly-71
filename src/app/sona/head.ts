// The head, drawn from the front in a 120-wide frame: the middle is x = 60, the eyes sit at y = 58 and the
// chin near y = 100. The corner critter animates parts of it by class: .ear (wags), .eye (blinks), .look
// (follows the pointer), .shut (closed eyes), .m0 (mouth at rest), .m1 (happy) and .m2 (oops).
import type { Colors, EarKind, HairKind, Horn, Look, Muzzle } from './model';
import { ink, light, lum, mix, shade } from './colour';
import { E, EF, F, L, P, blob, mirror, n, sym, thick, type Seg } from './geo';

const LW = 1.8;

// ---------- ears ----------
interface EarShape {
  out: string;
  inn: string;
  /** Where the ear sits on the right side: x from the middle, y, and its tilt in degrees. */
  at: [number, number, number];
  /** The tip, as the band of heights it covers in the ear's own frame. */
  tip: [number, number];
  /** Extra lines drawn over the ear: ridges, tufts. */
  more?: (c: Colors) => string;
  /** Where an earring hangs, in the ear's frame. */
  ring: [number, number];
}
export const EARS: Record<Exclude<EarKind, 'none'>, EarShape> = {
  round: {
    out: 'M-15 6C-17-14-10-24 0-24S17-14 15 6z',
    inn: 'M-8 4C-10-9-5-15 0-15S10-9 8 4z',
    at: [26, 30, 18],
    tip: [-30, -15],
    ring: [13, -6],
  },
  point: {
    out: 'M-15 8C-15-12-9-28 1-38 9-28 15-12 15 8z',
    inn: 'M-8 6C-8-8-4-18 1-26 6-18 9-8 8 6z',
    at: [25, 32, 14],
    tip: [-40, -22],
    ring: [13, -4],
  },
  cat: {
    out: 'M-17 8C-17-8-13-20-5-28 5-21 14-10 16 8z',
    inn: 'M-9 6C-10-4-8-12-4-18 3-12 8-4 8 6z',
    at: [27, 32, 10],
    tip: [-30, -16],
    ring: [13, -4],
  },
  tuft: {
    out: 'M-17 8C-17-8-13-20-5-28 5-21 14-10 16 8z',
    inn: 'M-9 6C-10-4-8-12-4-18 3-12 8-4 8 6z',
    at: [27, 32, 10],
    tip: [-30, -16],
    more: c => L('M-5-27q-2-9 2-17', c.fur3 === c.fur ? '#1d1a1f' : c.fur3, 3.2),
    ring: [13, -4],
  },
  fennec: {
    out: 'M-20 10C-22-18-14-44 2-58 14-42 22-18 20 10z',
    inn: 'M-11 8C-12-12-7-32 2-44 9-32 12-12 11 8z',
    at: [28, 34, 24],
    tip: [-62, -40],
    ring: [17, -2],
  },
  long: {
    out: 'M-10 10C-14-14-12-50 0-54S14-14 10 10z',
    inn: 'M-5 8C-8-14-6-40 0-43S8-14 5 8z',
    at: [17, 34, 9],
    tip: [-56, -36],
    ring: [9, 0],
  },
  lop: {
    out: 'M-8 0C-18 14-20 44-12 62-6 72 6 70 10 56 14 38 12 14 6 0z',
    inn: 'M-3 8C-10 20-12 42-7 54-3 60 3 59 5 51 8 38 7 20 2 8z',
    at: [38, 30, -14],
    tip: [48, 76],
    ring: [-2, 66],
  },
  floppy: {
    out: 'M-14 8C-16-4-10-14 0-15 12-15 18-6 18 6 17 20 10 28 2 27-6 26-12 18-14 8z',
    inn: 'M-7 6C-8-2-4-8 1-8 8-8 10-2 10 6 9 14 5 18 1 18-3 17-6 12-7 6z',
    at: [29, 30, 30],
    tip: [14, 30],
    ring: [14, 10],
  },
  horse: {
    out: 'M-10 8C-12-10-6-26 1-34 8-26 12-10 10 8z',
    inn: 'M-5 6C-6-6-3-16 1-22 5-16 6-6 5 6z',
    at: [22, 24, 14],
    tip: [-36, -22],
    ring: [9, -2],
  },
  deer: {
    out: 'M-12 8C-18-4-14-28 0-36 14-28 18-4 12 8z',
    inn: 'M-6 6C-10-2-8-20 0-26 8-20 10-2 6 6z',
    at: [31, 36, 62],
    tip: [-40, -26],
    ring: [11, 2],
  },
  mouse: {
    out: 'M-22 6C-26-20-14-34 0-34S26-20 22 6z',
    inn: 'M-13 4C-16-12-9-22 0-22S16-12 13 4z',
    at: [28, 30, 24],
    tip: [-36, -26],
    ring: [20, -4],
  },
  bat: {
    out: 'M-18 8C-20-16-12-42 4-54 10-40 16-22 20 8z',
    inn: 'M-10 6C-11-12-6-30 3-40 6-30 9-14 11 6z',
    at: [28, 32, 22],
    tip: [-56, -36],
    more: c => L('M-4 2q2-14 6-30M4 4q2-10 3-22', shade(c.inner, 0.3), 1.3),
    ring: [17, -2],
  },
  fin: {
    out: 'M-8 8L-18-6-10-6-16-22-6-14-8-34 4-16 12 8z',
    inn: 'M-4 4L-10-4-6-6-6-14-2-10-2-22 3-12 6 4z',
    at: [38, 42, 56],
    tip: [-40, -20],
    ring: [9, 2],
  },
  // a cobra's hood, one half each side, spread behind the head
  hood: {
    out: 'M-12-50C6-58 26-42 32-16 36 4 30 24 12 36L-12 36Z',
    inn: 'M-2-38C12-40 21-26 23-10 25 6 19 19 8 26L-2 26Z',
    at: [22, 66, 0],
    tip: [-60, -34],
    more: c => L('M6-28q7 3 10 10M8-8q7 2 11 8M7 12q6 2 9 7', shade(c.belly, 0.3), 1.2),
    ring: [26, 4],
  },
  feather: {
    out: 'M-9 8C-11-6-9-18-7-32L-3-22 0-34 3-22 7-32C9-18 11-6 9 8z',
    inn: 'M-4 6C-5-4-4-12-3-20L0-14 3-20C4-12 5-4 4 6z',
    at: [24, 30, 20],
    tip: [-36, -20],
    ring: [9, 0],
  },
  panel: {
    out: 'M-14 8L-8-30C-6-34-2-34 0-30L14 2C15 6 14 8 10 8z',
    inn: 'M-6 2L-4-20 7 2z',
    at: [29, 30, 16],
    tip: [-36, -18],
    ring: [11, 2],
  },
  swept: {
    out: 'M-9 8C-13-14-8-42 6-62 10-40 12-12 9 8z',
    inn: 'M-4 6C-6-12-3-34 5-50 7-32 7-10 4 6z',
    at: [27, 30, 36],
    tip: [-64, -42],
    ring: [9, -2],
  },
};

// ---------- head outlines ----------
/** The right half of each head outline, from the top middle round to the chin. */
function outline(l: Look): string {
  const c = l.cheeks;
  const R: Record<string, [[number, number], Seg[]]> = {
    round: [
      [60, 20],
      c
        ? [[80, 20, 97, 31, 100, 48], [109, 57], [102, 62], [108, 70], [99, 72], [101, 81], [91, 80], [85, 92, 73, 99, 60, 99]]
        : [[80, 20, 97, 31, 100, 48], [103, 64, 100, 82, 90, 91], [83, 97, 72, 99, 60, 99]],
    ],
    wide: [
      [60, 22],
      c
        ? [[86, 22, 104, 34, 106, 54], [113, 62], [106, 66], [111, 74], [102, 77], [103, 86], [93, 85], [86, 96, 72, 101, 60, 101]]
        : [[86, 22, 104, 34, 106, 54], [108, 74, 100, 92, 84, 98], [76, 101, 68, 102, 60, 102]],
    ],
    long: [
      [60, 16],
      c
        ? [[78, 16, 94, 26, 96, 44], [104, 52], [97, 56], [101, 63], [92, 66], [86, 78, 84, 96, 78, 104], [74, 110, 67, 112, 60, 112]]
        : [[78, 16, 94, 26, 96, 44], [98, 56, 93, 64, 88, 72], [84, 80, 84, 96, 78, 104], [74, 110, 67, 112, 60, 112]],
    ],
    wedge: [
      [60, 18],
      c
        ? [[82, 18, 99, 30, 100, 48], [108, 56], [100, 60], [104, 67], [96, 68], [86, 82, 70, 102, 60, 112]]
        : [[82, 18, 99, 30, 100, 48], [100, 62, 84, 86, 70, 102], [66, 108, 62, 112, 60, 112]],
    ],
    helmet: [
      [60, 16],
      c
        ? [[88, 16, 104, 30, 104, 52], [104, 74], [110, 80], [103, 84], [107, 92], [98, 94], [90, 100, 76, 102, 60, 102]]
        : [[88, 16, 104, 30, 104, 52], [104, 74], [104, 92, 88, 102, 60, 102]],
    ],
  };
  const [start, segs] = R[l.head];
  return sym(start, segs, 60);
}

/** How far down the chin comes, for framing the portrait and seating the head on the body. */
export const chin = (l: Look) => ({ round: 99, wide: 102, long: 112, wedge: 112, helmet: 102 })[l.head];

/** How much wider or narrower than a round head the top of this head is, for placing ears and hats. */
const spread = (l: Look) => ({ round: 0, wide: 5, long: -4, wedge: 0, helmet: 4 })[l.head];

// ---------- muzzles ----------
interface MuzzleArt {
  patch: string;
  nose: string;
  /** Where the mouth hangs from. */
  y: number;
}
function muzzle(m: Muzzle, c: Colors, l: Look): MuzzleArt {
  const snout = l.marks.includes('points') ? mix(c.belly, c.fur2, 0.72) : c.belly,
    nose = c.nose,
    shine = (x: number, y: number, rx = 2.6, ry = 1.3) => EF(x, y, rx, ry, '#ffffff', ' opacity=".5"');
  switch (m) {
    case 'cat':
      return {
        patch: F('M60 64c-9 0-13 2-19 4-9 3-13 9-9 16 5 9 16 13 28 13s23-4 28-13c4-7 0-13-9-16-6-2-10-4-19-4z', snout),
        nose: P('M52.5 70.5c0-4 15-4 15 0 0 4.5-5 7.5-7.5 7.5s-7.5-3-7.5-7.5z', nose, 1.2) + shine(57, 70.3),
        y: 78,
      };
    case 'dog':
      return {
        patch: F(
          'M60 46C66 46 68 58 72 63 84 65 91 73 89 82 86 92 73 97 60 97 47 97 34 92 31 82 29 73 36 65 48 63 52 58 54 46 60 46z',
          snout,
        ),
        nose: P('M49.5 67c0-5.5 21-5.5 21 0 0 6.5-6.5 10.5-10.5 10.5s-10.5-4-10.5-10.5z', nose, 1.2) + shine(55.5, 66.5, 3.2, 1.6),
        y: 78,
      };
    case 'bear':
      return {
        patch: F('M60 60c15 0 26 8 26 19s-11 19-26 19-26-8-26-19 11-19 26-19z', snout),
        nose: P('M50 69c0-6 20-6 20 0 0 5.5-6 8.5-10 8.5s-10-3-10-8.5z', nose, 1.2) + shine(55.5, 68, 3, 1.5),
        y: 78,
      };
    case 'horse':
      return {
        patch: F('M60 72c-16 0-27 9-27 21s11 18 27 18 27-6 27-18-11-21-27-21z', snout),
        nose: EF(49, 95, 3.4, 5, mix(nose, snout, 0.15)) + EF(71, 95, 3.4, 5, mix(nose, snout, 0.15)),
        y: 103,
      };
    case 'deer':
      return {
        patch: F('M60 76c-12 0-21 8-21 18s9 16 21 16 21-6 21-16-9-18-21-18z', snout),
        nose: P('M51 94c0-5 18-5 18 0 0 5.5-5.5 8.5-9 8.5s-9-3-9-8.5z', nose, 1.2) + shine(56, 93.5, 2.6, 1.3),
        y: 103,
      };
    case 'bunny':
      return {
        patch: EF(53.5, 79, 8.5, 7.5, snout) + EF(66.5, 79, 8.5, 7.5, snout),
        nose: P('M55 70.5c0-2.6 10-2.6 10 0 0 3-3 5.5-5 5.5s-5-2.5-5-5.5z', nose, 1.1),
        y: 76,
      };
    case 'rodent':
      return {
        patch: EF(52.5, 79, 9.5, 8, snout) + EF(67.5, 79, 9.5, 8, snout),
        nose: P('M54 71c0-3.6 12-3.6 12 0 0 3.4-3.6 5.6-6 5.6s-6-2.2-6-5.6z', nose, 1.1) + shine(57.5, 70.6, 1.8, 1),
        y: 77,
      };
    case 'beak':
      return {
        patch: '',
        nose:
          P('M45 66c4-6 26-6 30 0 2 7-6 19-15 23-9-4-17-16-15-23z', c.horn, 1.5) +
          L('M53 71q1-1.6 2.6-.6M67 71q-1-1.6-2.6-.6', ink(c.horn), 1.4) +
          F('M48 67c4-3 10-4 12-4', 'none', ` stroke="#ffffff" stroke-opacity=".45" stroke-width="2" stroke-linecap="round"`),
        y: 86,
      };
    case 'reptile':
      return {
        patch: F('M60 68c-19 0-33 7-35 17 2 10 16 16 35 16s33-6 35-16c-2-10-16-17-35-17z', snout),
        nose: L('M50 73q2.4-3.4 5.6-1.4M70 73q-2.4-3.4-5.6-1.4', nose, 2.2),
        y: 84,
      };
    case 'hognose':
      // a hognose snake's upturned, shovel-shaped snout, for digging
      return {
        patch:
          F('M60 68c-19 0-33 7-35 17 2 10 16 16 35 16s33-6 35-16c-2-10-16-17-35-17z', snout) +
          P('M50 75C50 66 54 58 60 57S70 66 70 75C66 78 54 78 50 75Z', mix(snout, c.fur, 0.45), 1.5) +
          L('M60 59V74', shade(mix(snout, c.fur, 0.45), 0.25), 1.2),
        nose: F('M54.5 77.5a1.6 1.2 0 1 0 .1 0zM65.5 77.5a1.6 1.2 0 1 0 .1 0z', ink(snout)),
        y: 86,
      };
    case 'shark':
      return { patch: '', nose: '', y: 80 };
    case 'visor':
      return {
        patch:
          P('M22 52c0-15 15-22 38-22s38 7 38 22v12c0 15-15 24-38 24s-38-9-38-24z', nose, 2) +
          F('M28 50c2-10 14-15 30-15', 'none', ` stroke="#ffffff" stroke-opacity=".22" stroke-width="4" stroke-linecap="round"`),
        nose: '',
        y: 74,
      };
    case 'pointed':
      return {
        patch: '',
        nose: P('M55 103c0-3.6 10-3.6 10 0 0 3.4-3 5.6-5 5.6s-5-2.2-5-5.6z', nose, 1.1),
        y: 96,
      };
  }
}

// ---------- eyes ----------
function eyes(l: Look, c: Colors, still = false): string {
  const led = l.muzzle === 'visor';
  const one = (x: number, side: number) => {
    const col = side > 0 && l.odd ? c.eye2 : c.eye,
      white = l.darkSclera ? mix('#141018', col, 0.12) : '#ffffff',
      pupil = '#140a12',
      lid = ink(c.fur),
      lash = l.lashes
        ? L(`M${x - side * 9} ${51}q${side * 9}-8 ${side * 18}-1.5M${x + side * 8.5} ${50}l${side * 4.5}-3.6M${x + side * 9.6} ${54}l${side * 5}-1.6`, lid, 2.2)
        : '';
    let open = '',
      shut = `M${x - 8} 59q8-9 16 0`;
    if (led) {
      open = `<g class="eye"><path d="M${x - 9} 61c0-9 5-13 9-13s9 4 9 13c-4-3-14-3-18 0z" fill="${col}" opacity=".35"/><g class="look"><path d="M${x - 7} 61c0-7 4-10 7-10s7 3 7 10c-3-2.4-11-2.4-14 0z" fill="${col}"/><path d="M${x - 4} 57c1-2.4 2.4-3.4 4-3.4" fill="none" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round" opacity=".7"/></g></g>`;
      shut = `M${x - 8} 59q8-6 16 0`;
      return open + (still ? '' : `<path class="shut" d="${shut}" fill="none" stroke="${col}" stroke-width="3.4" stroke-linecap="round"/>`);
    }
    switch (l.eyes) {
      case 'round':
        open = `<g class="eye">${E(x, 58, 8.5, 10, white, 1.4)}<g class="look">${EF(x, 59, 6, 7.5, col)}${EF(x, 59.5, 3.6, 5, pupil)}${EF(x + 2.2, 55.5, 2, 2, '#ffffff')}</g></g>`;
        break;
      case 'gem':
        open = `<g class="eye">${E(x, 58, 9.5, 10.5, col, 1.4)}${EF(x, 62, 7.5, 6, '#ffffff', ' opacity=".22"')}<g class="look">${EF(x, 58.5, 4.4, 5.6, pupil)}${EF(x + 3, 54, 2.3, 2.3, '#ffffff')}</g></g>`;
        break;
      case 'slit':
        open = `<g class="eye">${E(x, 58, 9.5, 10.5, col, 1.4)}${EF(x, 62, 7.5, 6, '#ffffff', ' opacity=".22"')}<g class="look">${EF(x, 58.5, 2.2, 8.4, pupil)}${EF(x + 3, 54, 2.1, 2.1, '#ffffff')}</g></g>`;
        break;
      case 'sleepy':
        open = `<g class="eye">${E(x, 59, 8.5, 9, white, 1.4)}<g class="look">${EF(x, 60.5, 6, 6.6, col)}${EF(x, 61, 3.4, 4.2, pupil)}${EF(x + 2, 58, 1.8, 1.8, '#ffffff')}</g>${F(`M${x - 10} 49h20v8.5q-10-3.4-20 0z`, c.fur)}${L(`M${x - 9} 57.5q9-3.4 18 0`, lid, 2.2)}</g>`;
        shut = `M${x - 8} 60q8-6 16 0`;
        break;
      case 'almond': {
        const d = `M${x - side * 10} ${61}q${side * 8}-12 ${side * 20}-6q${-side * 8} 10 ${-side * 20} 6z`;
        open = `<g class="eye">${P(d, white, 1.5)}<g class="look">${EF(x + side * 0.6, 58.6, 4.8, 5.4, col)}${EF(x + side * 0.6, 58.8, 2.4, 3.4, pupil)}${EF(x + side * 0.6 + 1.6, 56.6, 1.5, 1.5, '#ffffff')}</g></g>`;
        break;
      }
      case 'dot':
        open = `<g class="eye"><g class="look">${EF(x, 59, 4.6, 5.8, pupil)}${EF(x + 1.6, 56.6, 1.8, 1.8, '#ffffff')}</g></g>`;
        shut = `M${x - 6} 59q6-7 12 0`;
        break;
      case 'anime':
        open = `<g class="eye">${E(x, 57, 9, 12, white, 1.4)}<g class="look">${EF(x, 58.5, 7.2, 9.6, col)}${EF(x, 61.5, 5.4, 5.4, light(col, 0.35))}${EF(x, 58, 3.6, 5.4, pupil)}${EF(x + 3, 53.5, 2.6, 3, '#ffffff')}${EF(x - 3, 63, 1.4, 1.4, '#ffffff')}</g>${L(`M${x - 9.6} 49q9.6-7 19.2 0`, lid, 3)}</g>`;
        shut = `M${x - 9} 58q9-10 18 0`;
        break;
    }
    return open + lash + (still ? '' : `<path class="shut" d="${shut}" fill="none" stroke="${l.eyes === 'dot' ? pupil : lid}" stroke-width="3" stroke-linecap="round"/>`);
  };
  return one(42, -1) + one(78, 1);
}

// ---------- mouths ----------
function mouths(l: Look, c: Colors, y: number, still = false): string {
  const d = ink(l.muzzle === 'beak' ? c.horn : l.muzzle === 'shark' || l.muzzle === 'reptile' || l.muzzle === 'hognose' ? c.fur : c.belly),
    led = l.muzzle === 'visor',
    lc = led ? c.eye : d,
    tongue = mix(c.inner, '#e8506e', 0.6),
    inside = '#2a0f1a',
    w = led ? 2.8 : 2.4;
  let m0: string;
  if (l.muzzle === 'beak') m0 = '';
  else if (l.muzzle === 'shark')
    m0 = `${P(`M32 ${y - 2}q28 16 56 0q-6 14-28 15-22-1-28-15z`, inside, 1.6)}${F(`M36 ${y}l3 4 3-3.4 3 4.4 3-4.2 3 4.6 3-4.4 3 4.6 3-4.4 3 4.6 3-4.4 3 4.4 3-4.2 3 3.4 3-4z`, '#ffffff')}`;
  else if ((l.muzzle === 'reptile' || l.muzzle === 'hognose') && l.mouth === 'smile') m0 = L(`M30 ${y}q30 12 60 0`, d, 2.4);
  else
    switch (l.mouth) {
      case 'smile':
        m0 = L(`M60 ${y}v3q-1 5-8 4M60 ${y + 3}q1 5 8 4`, lc, w);
        break;
      case 'cat':
        m0 = L(`M60 ${y}v4q-2 5-7 4.5-4-.5-5-4M60 ${y + 4}q2 5 7 4.5 4-.5 5-4`, lc, w);
        break;
      case 'grin':
        m0 = `${P(`M46 ${y + 2}q14 10 28 0-2 12-14 12t-14-12z`, inside, 1.6)}${F(`M50 ${y + 3.6}l2.4 5 2.4-4.4zM70 ${y + 3.6}l-2.4 5-2.4-4.4z`, '#ffffff')}${F(`M53 ${y + 11}q7-4 14 0-3 3-7 3t-7-3z`, tongue)}`;
        break;
      case 'blep':
        m0 = L(`M60 ${y}v3q-1 5-8 4M60 ${y + 3}q1 5 8 4`, lc, w) + P(`M56 ${y + 5}q4 10 8 0z`, tongue, 1.2);
        break;
      case 'smug':
        m0 = L(`M60 ${y}v3q2 5 10 2.6M60 ${y + 3}q-3 3-7 2`, lc, w);
        break;
      case 'flat':
        m0 = L(`M60 ${y}v4M53 ${y + 6}h14`, lc, w);
        break;
      case 'hiss': {
        // a snake's forked tongue, out to taste the air
        const curve = l.muzzle === 'reptile' || l.muzzle === 'hognose' || l.muzzle === 'pointed' ? `M34 ${y}q26 10 52 0` : `M60 ${y}v3q-1 5-8 4M60 ${y + 3}q1 5 8 4`;
        m0 = L(curve, lc, w) + P(`M58.7 ${y + 5}V${y + 13}L54.6 ${y + 19}l1.5 1L60 ${y + 15.4}l3.9 4.6 1.5-1L61.3 ${y + 13}V${y + 5}Z`, tongue, 1);
        break;
      }
      case 'open':
        m0 = `${P(`M49 ${y + 3}q11 5 22 0-2 12-11 12t-11-12z`, inside, 1.6)}${F(`M54 ${y + 11}q6-4 12 0-2 4-6 4t-6-4z`, tongue)}`;
        break;
    }
  if (led) m0 = L(l.mouth === 'cat' ? `M44 ${y}l5 4 5-4 6 4 6-4 5 4 5-4` : `M44 ${y + 2}q16 8 32 0`, c.eye, 3);
  if (l.muzzle === 'rodent' && !led) m0 += P(`M56.5 ${y + 6}h7v5.4q-3.5 1.4-7 0z`, '#fffaf2', 1);
  const m1 =
    l.muzzle === 'beak'
      ? P(`M48 ${y - 4}q12 12 24 0-4 12-12 14-8-2-12-14z`, mix(c.horn, '#c0392b', 0.25), 1.4)
      : led
        ? L(`M44 ${y}q16 12 32 0`, c.eye, 3)
        : `${P(`M49 ${y + 4}q11 5 22 0-2 12-11 12T49 ${y + 4}z`, inside, 1.6)}${F(`M54 ${y + 12}q6-4 12 0-2 4-6 4t-6-4z`, tongue)}`;
  const m2 = led ? L(`M48 ${y + 6}q12-7 24 0`, c.eye, 3) : L(`M52 ${y + 11}q8-7 16 0`, lc, 2.6);
  if (still) return `<g class="m0">${m0}</g>`;
  return `<g class="m0">${m0}</g><g class="m1">${m1}</g><g class="m2">${m2}</g>`;
}

// ---------- hair ----------
interface HairArt {
  back: string;
  front: string;
}
function hair(kind: HairKind, fill: string, line: string): HairArt {
  const H = (d: string) => `<path d="${d}" fill="${fill}" stroke="${line}" stroke-width="${LW}" stroke-linejoin="round"/>`;
  const bangs = H('M30 40C34 20 86 20 90 40 80 32 74 36 68 30 64 36 56 36 52 30 46 36 40 32 30 40z');
  switch (kind) {
    case 'none':
      return { back: '', front: '' };
    case 'tuft':
      return { back: '', front: H('M49 25C51 13 56 7 59 1 61 9 65 8 70 2 70 11 70 19 68 25z') };
    case 'messy':
      return { back: '', front: H('M33 32L38 14 45 24 49 6 56 21 62 3 67 21 75 8 77 25 86 16 87 33Q60 22 33 32z') };
    case 'spiky':
      return { back: '', front: H('M28 38L21 10 40 24 42-6 55 17 63-10 70 17 84-4 82 24 100 10 93 38Q60 24 28 38z') };
    case 'swoop':
      return {
        back: H('M26 40C22 64 26 86 34 98H86C94 86 98 64 94 40z'),
        front: H('M90 30C72 16 40 20 28 40 23 51 25 64 32 72 34 61 39 53 47 48 57 41 72 37 90 38z') + H('M32 32C40 12 82 10 92 30 80 24 50 22 32 32z'),
      };
    case 'long':
      return { back: H('M19 40C13 80 17 132 29 152H91C103 132 107 80 101 40 90 16 30 16 19 40z'), front: bangs };
    case 'ponytail':
      return { back: H('M84 24C106 18 120 40 114 70 110 92 99 106 94 116 96 92 100 70 91 48z') + H('M84 22l8-4 4 8-8 4z'), front: bangs };
    case 'pigtails': {
      const tail = H('M91 40C108 46 115 70 109 96 105 110 97 117 94 119 98 100 98 72 87 52z') + H('M88 40l7-3 3 7-7 3z');
      return { back: tail + mirror(tail, 60), front: bangs };
    }
    case 'mohawk':
      return { back: '', front: H('M50 32L43 9 53 17 55-6 61 13 67-8 69 15 78 4 72 32z') };
    case 'curly':
      return {
        back: '',
        front: [
          [38, 32, 9],
          [48, 23, 10],
          [60, 19, 10.5],
          [72, 23, 10],
          [82, 32, 9],
          [44, 35, 7],
          [76, 35, 7],
        ]
          .map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${line}" stroke-width="${LW}"/>`)
          .join(''),
      };
    case 'bun':
      return {
        back: `<circle cx="60" cy="6" r="13" fill="${fill}" stroke="${line}" stroke-width="${LW}"/>`,
        front: H('M34 36C40 20 80 20 86 36 78 30 70 34 64 28 58 34 50 30 34 36z'),
      };
    case 'mane': {
      let d = '';
      for (let i = 0; i <= 22; i++) {
        const a = (i / 22) * Math.PI * 2 - Math.PI / 2,
          r = i % 2 ? 46 : 57;
        d += `${i ? 'L' : 'M'}${n(60 + Math.cos(a) * r)} ${n(64 + Math.sin(a) * r * 0.98)}`;
      }
      return { back: H(d + 'z'), front: H('M48 26C50 14 56 8 60 2 62 10 66 9 72 3 72 13 72 20 70 26z') };
    }
    case 'forelock':
      return {
        back: H('M64 12C88 10 106 30 110 56 114 82 106 108 97 126 99 102 97 78 88 58 80 40 72 30 62 26z'),
        front: H('M49 21C44 33 46 45 53 54 55 43 59 36 61 30 63 39 67 45 72 47 73 34 70 23 65 16z'),
      };
  }
}

// ---------- horns ----------
function horns(h: Horn, c: Colors): { back: string; front: string } {
  const col = c.horn,
    line = ink(col);
  const pair = (d: string, more = '') => {
    const one = P(d, col, LW) + more;
    return one + mirror(one, 60);
  };
  switch (h) {
    case 'none':
      return { back: '', front: '' };
    case 'unicorn':
      return {
        back: '',
        front:
          P('M52.5 36L60-22 67.5 36Q60 40 52.5 36z', col, LW) +
          L('M55 26l10-5M56 15l8-4.5M57 5l6-3.6M58.4-5l3.4-2.4', line, 1.4) +
          F('M57 30L60-14', 'none', ` stroke="#ffffff" stroke-opacity=".55" stroke-width="1.8" stroke-linecap="round"`),
      };
    case 'dragon':
      return { back: pair('M73 30C77 14 88 2 103-8 95 8 91 20 89 34z', L('M80 22l6 2M85 12l5 2.4', line, 1.2)), front: '' };
    case 'goat':
      return { back: pair('M70 27C72 11 78-1 88-10 90-1 85 14 81 30z', L('M74 18l7 2M76 9l7 2.4M80 0l5 2', line, 1.2)), front: '' };
    case 'ram': {
      const curl = `M80 30c14-8 30 0 30 16s-12 26-24 20-10-18 0-18 8 10 2 12`;
      const one = thick(curl, col, 9, 1.6) + L('M88 26l2 6M100 32l-3 5M106 46l-5 1', line, 1.2);
      return { back: '', front: one + mirror(one, 60) };
    }
    case 'bull':
      return { back: '', front: pair('M84 36C97 34 107 25 111 10 116 25 110 42 89 46z') };
    case 'antlers': {
      const one =
        thick('M71 30C75 15 80 4 88-15', col, 5, 1.4) +
        thick('M77 13l-9-11M81 3l11-8M85-6l-4-11M88-15l6-6', col, 3.6, 1.3);
      return { back: one + mirror(one, 60), front: '' };
    }
    case 'nubs':
      return { back: '', front: pair('M73 30l4-11 6 10z') };
  }
}

// ---------- the whole head ----------
export interface HeadExtras {
  /** Drawn at the very back: hat brims that go behind. */
  hatBack?: string;
  /** Hats the ears poke through: drawn before the ears. */
  hatLow?: string;
  /** Hats drawn over everything. */
  hatHigh?: string;
  /** Glasses, patches. */
  face?: string;
  /** An earring, in the ear's own frame; given the ring point. */
  jewel?: (x: number, y: number) => string;
  /** Long hair is cut off here (the portrait's bottom edge). */
  cutAt?: number;
  /** Leave out hair that hangs below the chin: the doll draws it behind the body instead (see hairBehind). */
  skipBack?: boolean;
  /** Only the face at rest: no closed eyes or other mouths for the corner critter's moods. */
  still?: boolean;
}

/** Hairstyles that hang down past the chin, behind the shoulders. */
const HANGING: HairKind[] = ['long', 'ponytail', 'pigtails', 'forelock', 'swoop'];

/** Hair that hangs behind the body, in the head's frame. Empty for styles that stay round the head. */
export function hairBehind(l: Look, k: string): string {
  return HANGING.includes(l.hair) ? hair(l.hair, `url(#${k}g)`, ink(l.colors.hair)).back : '';
}

/** Draws the head. k makes this drawing's ids unique on the page. */
export function head(l: Look, k: string, x: HeadExtras = {}): string {
  const c = l.colors,
    has = (m: string) => l.marks.includes(m as any),
    out = outline(l),
    s = spread(l),
    clip = `${k}h`,
    dark = lum(c.fur) < 0.03;
  // ---- ears ----
  const earArt = () => {
    if (l.ears === 'none') return x.jewel ? x.jewel(20, 66) + x.jewel(100, 66) : '';
    const e = EARS[l.ears],
      earFill = has('darkears') ? c.fur3 : has('points') ? c.fur2 : c.fur,
      innFill = l.ears === 'panel' ? c.fur2 : l.ears === 'hood' ? c.belly : l.ears === 'fin' ? mix(c.inner, c.fur, 0.3) : c.inner,
      tipId = `${k}t`,
      tip = has('tips')
        ? `<clipPath id="${tipId}"><rect x="-40" y="${e.tip[0]}" width="80" height="${e.tip[1] - e.tip[0]}"/></clipPath>`
        : '';
    const one = (m: number) =>
      `<g transform="translate(${60 + m * (e.at[0] + s)} ${e.at[1]}) rotate(${m * e.at[2]}) scale(${m} 1)"><g class="ear">${P(e.out, earFill, LW)}${F(e.inn, innFill)}${has('tips') ? `<path d="${e.out}" fill="${c.fur3}" clip-path="url(#${tipId})"/>` : ''}${e.more ? e.more(c) : ''}${x.jewel ? x.jewel(e.ring[0], e.ring[1]) : ''}</g></g>`;
    return tip + one(-1) + one(1);
  };
  // ---- markings on the face, clipped to the head ----
  const mk: string[] = [];
  if (has('mask'))
    mk.push(F('M12 52C24 40 50 44 60 53 70 44 96 40 108 52 106 64 97 72 82 70 72 68 66 62 60 64 54 62 48 68 38 70 23 72 14 64 12 52z', c.fur2));
  if (has('patches')) {
    const p = F('M29 50C25 62 31 77 44 75 55 73 55 58 48 50 42 43 34 44 29 50z', c.fur2);
    mk.push(p + mirror(p, 60));
  }
  if (has('blaze')) mk.push(F('M53 14C56 30 55 50 53 68H67C65 50 64 30 67 14z', c.fur2));
  if (has('skunk')) mk.push(F('M45 14C49 30 53 46 55 62H65C67 46 71 30 75 14z', c.fur2));
  if (has('stripes'))
    mk.push(L('M60 22v12M48 25l2.4 8M72 25l-2.4 8M10 58l14 2M12 68l12-2M110 58l-14 2M108 68l-12-2', c.fur2, 4.4));
  if (has('spots'))
    mk.push(F('M34 36a8 6-18 1 0 16 0 8 6-18 1 0-16 0zM82 33a4.5 4.5 0 1 0 .1 0zM90 42a3 3 0 1 0 .1 0z', c.fur2));
  if (has('rosettes'))
    mk.push(
      [
        [40, 33, 5],
        [80, 30, 4.4],
        [90, 44, 3.6],
        [29, 46, 3.4],
        [60, 24, 3.6],
      ]
        .map(([cx, cy, r]) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${mix(c.fur, c.fur2, 0.25)}" stroke="${c.fur2}" stroke-width="2.6"/>`)
        .join(''),
    );
  if (has('blotches'))
    mk.push(
      [
        [38, 30, 9, 6, 1],
        [80, 26, 8, 6, 2],
        [60, 18, 7, 5, 3],
        [20, 50, 6, 8, 4],
        [100, 50, 6, 8, 5],
      ]
        .map(([x, y, rx, ry, s]) => F(blob(x, y, rx, ry, s), c.fur2) + F(blob(x, y, rx * 0.35, ry * 0.35, s + 9), c.fur3))
        .join(''),
    );
  if (has('saddles'))
    // a boa's dark stripe down the middle of the head, and one back from each eye
    mk.push(F('M52 4C55 16 56 30 60 44 64 30 65 16 68 4Z', c.fur2) + L('M28 60L10 72M92 60L110 72', c.fur2, 5));
  if (has('tear')) mk.push(L('M50 63C50 71 48 79 43 86M70 63C70 71 72 79 77 86', c.fur2, 3.2));
  if (has('calico')) mk.push(F('M18 30C32 17 52 22 54 40 56 57 39 63 25 57 14 51 12 38 18 30zM79 21C91 17 104 27 102 42 93 40 83 36 79 21z', c.fur2));
  if (has('scales'))
    mk.push(
      L(
        'M44 30q4-4 8 0q4-4 8 0q4-4 8 0q4-4 8 0M40 38q4-4 8 0q4-4 8 0q4-4 8 0q4-4 8 0q4-4 8 0M48 22q4-4 8 0q4-4 8 0q4-4 8 0',
        shade(c.fur, 0.25),
        1.4,
        ' opacity=".8"',
      ),
    );
  if (l.muzzle === 'shark' || l.muzzle === 'pointed')
    mk.push(F(l.muzzle === 'shark' ? 'M0 74Q60 94 120 74V130H0z' : 'M0 76Q60 70 120 76V130H0z', c.belly));
  if (has('points')) mk.push(EF(60, 74, 30, 27, c.fur2, ' opacity=".55"'));
  const face = mk.length ? `<clipPath id="${clip}"><path d="${out}"/></clipPath><g clip-path="url(#${clip})">${mk.join('')}</g>` : '';
  // ---- the rest ----
  const mz = muzzle(l.muzzle, c, l),
    hr = hair(l.hair, `url(#${k}g)`, ink(c.hair)),
    hn = horns(l.horns, c),
    grad = `<linearGradient id="${k}g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c.hair}"/><stop offset="1" stop-color="${c.hair2}"/></linearGradient>`,
    cutBack = x.cutAt !== undefined && hr.back ? `<clipPath id="${k}c"><rect x="-60" y="-80" width="240" height="${x.cutAt + 80}"/></clipPath>` : '',
    back = !hr.back || (x.skipBack && HANGING.includes(l.hair)) ? '' : cutBack ? `<g clip-path="url(#${k}c)">${hr.back}</g>` : hr.back,
    spines = l.spines ? P('M50 22L53 4 58 18 62 0 66 18 71 4 72 24z', c.fur2, LW) : '',
    blush = l.blush && l.muzzle !== 'visor' ? EF(30, 73, 5.4, 3.2, c.inner, ' opacity=".55"') + EF(90, 73, 5.4, 3.2, c.inner, ' opacity=".55"') : '',
    visorBlush = l.blush && l.muzzle === 'visor' ? L('M30 70l4-4M35 71l4-4M85 66l4 4M80 67l4 4', '#ff6fa8', 1.8) : '',
    freckles = l.freckles
      ? F('M31 71a1.4 1.4 0 1 0 .1 0zM36 75a1.4 1.4 0 1 0 .1 0zM27 76a1.3 1.3 0 1 0 .1 0zM89 71a1.4 1.4 0 1 0 .1 0zM84 75a1.4 1.4 0 1 0 .1 0zM93 76a1.3 1.3 0 1 0 .1 0z', shade(c.belly === c.fur ? c.fur : mix(c.fur, '#7a3a1a', 0.4), 0.2))
      : '',
    whisk = l.whiskers
      ? L('M31 76q-13-3-26-1M31 81q-12 1-24 6M89 76q13-3 26-1M89 81q12 1 24 6', dark ? '#cfc6da' : ink(c.fur), 1.7, ` opacity="${dark ? 0.8 : 0.55}"`)
      : '',
    gills = l.gills ? L('M18 64q6 6 4 14M23 62q6 6 4 14M102 64q-6 6-4 14M97 62q-6 6-4 14', ink(c.fur), 1.6) : '';
  const ears = earArt();
  return (
    `<defs>${grad}${cutBack}</defs>` +
    (x.hatBack || '') +
    back +
    hn.back +
    spines +
    (x.hatLow ? '' : ears) +
    `<path d="${out}" fill="${c.fur}" stroke="${ink(c.fur)}" stroke-width="${LW}" stroke-linejoin="round"/>` +
    face +
    mz.patch +
    blush +
    visorBlush +
    freckles +
    whisk +
    gills +
    eyes(l, c, x.still) +
    mz.nose +
    mouths(l, c, mz.y, x.still) +
    hn.front +
    hr.front +
    (x.hatLow ? x.hatLow + ears : '') +
    (x.face || '') +
    (x.hatHigh || '')
  );
}
