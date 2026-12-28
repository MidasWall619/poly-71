// Small drawing helpers for the doll: outlined shapes, symmetric paths, and smooth curves through points.
import { ink } from './colour';

/** An outlined, filled path. w is the line width. */
export const P = (d: string, fill: string, w = 1.8, extra = '') =>
  `<path d="${d}" fill="${fill}" stroke="${ink(fill.startsWith('url') ? '#888888' : fill)}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"${extra}/>`;

/** An outlined path whose line colour is given, for fills that are patterns. */
export const PL = (d: string, fill: string, line: string, w = 1.8, extra = '') =>
  `<path d="${d}" fill="${fill}" stroke="${line}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"${extra}/>`;

/** A filled path with no outline. */
export const F = (d: string, fill: string, extra = '') => `<path d="${d}" fill="${fill}"${extra}/>`;

/** A stroked line with round ends. */
export const L = (d: string, color: string, w: number, extra = '') =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"${extra}/>`;

/** A thick stroked line drawn with an outline: a darker, wider line under it. */
export const thick = (d: string, color: string, w: number, line = 1.8) =>
  L(d, ink(color), w + line * 2) + L(d, color, w);

/** An outlined ellipse. */
export const E = (cx: number, cy: number, rx: number, ry: number, fill: string, w = 1.8, extra = '') =>
  `<ellipse cx="${n(cx)}" cy="${n(cy)}" rx="${n(rx)}" ry="${n(ry)}" fill="${fill}" stroke="${ink(fill)}" stroke-width="${w}"${extra}/>`;

/** A filled ellipse with no outline. */
export const EF = (cx: number, cy: number, rx: number, ry: number, fill: string, extra = '') =>
  `<ellipse cx="${n(cx)}" cy="${n(cy)}" rx="${n(rx)}" ry="${n(ry)}" fill="${fill}"${extra}/>`;

/** Numbers short enough for SVG: two decimals at most. */
export const n = (v: number) => String(Math.round(v * 100) / 100);

/** Mirrors a drawing left to right about x = c. */
export const mirror = (svg: string, c: number) => `<g transform="translate(${2 * c} 0) scale(-1 1)">${svg}</g>`;

/** One segment of a right-half outline: [x, y] is a straight line, [x1, y1, x2, y2, x, y] a curve. */
export type Seg = number[];

/** A closed outline that is the same on both sides: the right half is given from the top middle down to
 *  the bottom middle, and the left half is that, mirrored and walked back up. */
export function sym(start: [number, number], segs: Seg[], c: number): string {
  let d = `M${n(start[0])} ${n(start[1])}`;
  for (const s of segs) d += s.length === 2 ? `L${s.map(n).join(' ')}` : `C${s.map(n).join(' ')}`;
  const ends: [number, number][] = [start, ...segs.map(s => [s[s.length - 2], s[s.length - 1]] as [number, number])],
    m = (x: number) => n(2 * c - x);
  for (let i = segs.length - 1; i >= 0; i--) {
    const s = segs[i],
      from = ends[i];
    d +=
      s.length === 2
        ? `L${m(from[0])} ${n(from[1])}`
        : `C${m(s[2])} ${n(s[3])} ${m(s[0])} ${n(s[1])} ${m(from[0])} ${n(from[1])}`;
  }
  return d + 'Z';
}

/** Points to pass a smooth curve through, each [x, y]. */
export type Knots = [number, number][];

/** Curve segments (Catmull-Rom, as cubic Béziers) through the knots, without the first point. */
export function through(k: Knots): Seg[] {
  const out: Seg[] = [];
  for (let i = 0; i < k.length - 1; i++) {
    const a = k[Math.max(0, i - 1)],
      b = k[i],
      c = k[i + 1],
      d = k[Math.min(k.length - 1, i + 2)];
    out.push([b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6, c[0] - (d[0] - b[0]) / 6, c[1] - (d[1] - b[1]) / 6, c[0], c[1]]);
  }
  return out;
}

/** The x where a curve through knots (going steadily down) reaches height y. */
export function xAt(k: Knots, y: number): number {
  if (y <= k[0][1]) return k[0][0];
  if (y >= k[k.length - 1][1]) return k[k.length - 1][0];
  const segs = through(k);
  let from = k[0];
  for (const s of segs) {
    if (y <= s[5]) {
      let lo = 0,
        hi = 1;
      const at = (t: number) => {
        const u = 1 - t;
        return [
          u * u * u * from[0] + 3 * u * u * t * s[0] + 3 * u * t * t * s[2] + t * t * t * s[4],
          u * u * u * from[1] + 3 * u * u * t * s[1] + 3 * u * t * t * s[3] + t * t * t * s[5],
        ];
      };
      for (let i = 0; i < 30; i++) {
        const mid = (lo + hi) / 2;
        if (at(mid)[1] < y) lo = mid;
        else hi = mid;
      }
      return at((lo + hi) / 2)[0];
    }
    from = [s[4], s[5]];
  }
  return k[k.length - 1][0];
}

/** The knots between heights y0 and y1, with new end knots exactly at those heights. Knots are pushed out by grow. */
export function cut(k: Knots, y0: number, y1: number, grow = 0, c = 150): Knots {
  const side = (x: number) => (x >= c ? 1 : -1),
    out: Knots = [[xAt(k, y0), y0]];
  for (const p of k) if (p[1] > y0 + 2 && p[1] < y1 - 2) out.push([p[0], p[1]]);
  out.push([xAt(k, y1), y1]);
  return out.map(([x, y]) => [x + side(x) * grow, y]);
}

/** The middle of a list of knots' segments as a path continuing from the first knot. */
export const cont = (k: Knots) =>
  through(k)
    .map(s => `C${s.map(n).join(' ')}`)
    .join('');

/** An uneven round blob, the same every time for the same seed: a python's blotch, a cow's patch. */
export function blob(x: number, y: number, rx: number, ry: number, seed: number, turn = 0): string {
  const k = 7,
    pts: [number, number][] = [],
    ct = Math.cos(turn),
    st = Math.sin(turn);
  for (let i = 0; i < k; i++) {
    const a = (i / k) * Math.PI * 2,
      r = 0.78 + 0.22 * Math.sin(seed * 12.9898 + i * 4.1414),
      px = Math.cos(a) * rx * r,
      py = Math.sin(a) * ry * r;
    pts.push([x + px * ct - py * st, y + px * st + py * ct]);
  }
  const mid = (i: number) => {
    const p = pts[i % k],
      q = pts[(i + 1) % k];
    return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  };
  let d = `M${n(mid(0)[0])} ${n(mid(0)[1])}`;
  for (let i = 1; i <= k; i++) d += `Q${n(pts[i % k][0])} ${n(pts[i % k][1])} ${n(mid(i)[0])} ${n(mid(i)[1])}`;
  return d + 'Z';
}
