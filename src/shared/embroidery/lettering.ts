// Embroidered words. Two kinds of letters:
//   stroke fonts (Sans, Script: the Hershey single-stroke fonts) sewn as satin columns along each stroke, the classic
//     embroidery lettering, or as a triple running line for very small text
//   outline fonts (Round: Fredoka, Bold: Archivo Black, the app's own) filled, or bordered in satin or a line, for
//     big letters
// Sizes are the height of a capital letter in mm. Letters come out left to right, so the machine jumps little.

import type { Font } from 'opentype.js';
import { HERSHEY } from './hershey';
import type { EmbObject, StitchKind } from './digitize';
import type { Thread } from './design';

type V2 = [number, number];
export type LetterFont = 'Sans' | 'Script' | 'Round' | 'Bold';
export const STROKE_FONTS: LetterFont[] = ['Sans', 'Script'];
export interface LetterOptions {
  text: string;
  font: LetterFont;
  /** Capital height, mm. */
  height: number;
  /** satin or run for stroke fonts; fill, satin (border) or run (border) for outline fonts. */
  kind: StitchKind;
  /** Satin column width, mm (stroke fonts) or border width (outline fonts). */
  width?: number;
  /** Extra space between letters, mm. */
  spacing?: number;
  /** Line spacing, as a multiple of the capital height. */
  lineGap?: number;
  align?: 'left' | 'center' | 'right';
}
/** A good satin width for a letter height: about a ninth of it, between 0.8 and 4 mm. */
export const satinWidthFor = (h: number) => Math.round(Math.max(0.8, Math.min(4, h / 9)) * 10) / 10;

/** A sentence saying what's wrong with the options, or ''. */
export function letteringProblem(o: LetterOptions): string {
  if (!o.text.trim()) return 'Type some words.';
  if (!(o.height > 0)) return 'Give the letters a height.';
  const stroke = STROKE_FONTS.includes(o.font);
  if (stroke && o.kind === 'fill')
    return `${o.font} is a single-stroke font: sew it in satin or as a line. For filled letters pick Round or Bold.`;
  if (stroke && o.kind === 'satin' && o.height < 4)
    return 'Satin letters need to be at least 4 mm tall to read. Make them bigger, or sew them as a line.';
  if (!stroke && o.kind === 'fill' && o.height < 8)
    return 'Filled letters need to be at least 8 mm tall. Make them bigger, or use Sans or Script in satin.';
  return '';
}

// ---------- stroke fonts ----------
/** The strokes of one Hershey glyph, as polylines in its own units. */
function strokes(d: string): V2[][] {
  const out: V2[][] = [];
  for (const part of d.split('M').filter(Boolean)) {
    const pts = part
      .replace('L', ' ')
      .trim()
      .split(/\s+/)
      .map(t => t.split(',').map(Number) as V2)
      .filter(p => p.length === 2 && p.every(Number.isFinite));
    if (pts.length) out.push(pts);
  }
  return out;
}
/** Splits a polyline where it turns sharply, so each satin column follows a smooth run. */
function smoothRuns(p: V2[], maxTurn = 55): V2[][] {
  const out: V2[][] = [];
  let cur: V2[] = [p[0]];
  for (let i = 1; i < p.length; i++) {
    cur.push(p[i]);
    if (i < p.length - 1) {
      const a = Math.atan2(p[i][1] - p[i - 1][1], p[i][0] - p[i - 1][0]),
        b = Math.atan2(p[i + 1][1] - p[i][1], p[i + 1][0] - p[i][0]);
      let t = Math.abs(((b - a) * 180) / Math.PI);
      if (t > 180) t = 360 - t;
      if (t > maxTurn) {
        out.push(cur);
        cur = [p[i]];
      }
    }
  }
  if (cur.length > 1) out.push(cur);
  return out;
}
interface Glyphs {
  /** Per letter: its pieces (closed outlines with holes, or open strokes), already placed in mm, y up. */
  letters: { strokes: V2[][]; areas: { outer: V2[]; holes: V2[][] }[] }[];
}
function strokeText(o: LetterOptions): Glyphs {
  const font = HERSHEY[o.font as 'Sans' | 'Script'],
    k = o.height / 21,
    gap = o.spacing ?? 0,
    lines = o.text.split('\n'),
    lh = o.height * (o.lineGap ?? 1.6),
    widthOf = (s: string) =>
      [...s].reduce((w, ch) => {
        const g = font[ch.charCodeAt(0) - 33];
        return w + (g ? g[1] * 2 * k : 8 * 2 * k) + gap;
      }, -gap),
    letters: Glyphs['letters'] = [];
  lines.forEach((line, li) => {
    const w = widthOf(line),
      x0 = o.align === 'left' ? 0 : o.align === 'right' ? -w : -w / 2,
      base = -li * lh;
    let x = x0;
    for (const ch of line) {
      const g = font[ch.charCodeAt(0) - 33];
      if (!g) {
        x += 8 * 2 * k + gap;
        continue;
      }
      letters.push({
        strokes: strokes(g[0]).map(s => s.map(([gx, gy]) => [x + gx * k, base + (22 - gy) * k] as V2)),
        areas: [],
      });
      x += g[1] * 2 * k + gap;
    }
  });
  return { letters };
}

// ---------- outline fonts ----------
function flatten(
  cmds: { type: string; x?: number; y?: number; x1?: number; y1?: number; x2?: number; y2?: number }[],
): V2[][] {
  const loops: V2[][] = [];
  let cur: V2[] = [];
  let at: V2 = [0, 0];
  for (const c of cmds) {
    if (c.type === 'M') {
      if (cur.length > 2) loops.push(cur);
      at = [c.x!, c.y!];
      cur = [at];
    } else if (c.type === 'L') {
      at = [c.x!, c.y!];
      cur.push(at);
    } else if (c.type === 'Q') {
      const p0 = at,
        p1: V2 = [c.x1!, c.y1!],
        p2: V2 = [c.x!, c.y!];
      for (let i = 1; i <= 8; i++) {
        const t = i / 8,
          u = 1 - t;
        cur.push([
          u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0],
          u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1],
        ]);
      }
      at = p2;
    } else if (c.type === 'C') {
      const p0 = at,
        p1: V2 = [c.x1!, c.y1!],
        p2: V2 = [c.x2!, c.y2!],
        p3: V2 = [c.x!, c.y!];
      for (let i = 1; i <= 12; i++) {
        const t = i / 12,
          u = 1 - t;
        cur.push([
          u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
          u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
        ]);
      }
      at = p3;
    } else if (c.type === 'Z') {
      if (cur.length > 2) loops.push(cur);
      cur = [];
    }
  }
  if (cur.length > 2) loops.push(cur);
  // a closing point repeating the first
  return loops.map(l =>
    l.length > 1 && l[0][0] === l[l.length - 1][0] && l[0][1] === l[l.length - 1][1] ? l.slice(0, -1) : l,
  );
}
export const loopArea = (l: V2[]) => {
  let a = 0;
  for (let i = 0; i < l.length; i++) {
    const p = l[i],
      q = l[(i + 1) % l.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
};
export function insidePoly(p: V2, poly: V2[]) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i],
      b = poly[j];
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}
/** Loops into areas: a loop inside an even number of others is an outline, inside an odd number a hole in the smallest one around it. */
export function areasOf(loops: V2[][]): { outer: V2[]; holes: V2[][] }[] {
  const depth = loops.map(
      (l, i) =>
        loops.filter((m, j) => j !== i && Math.abs(loopArea(m)) > Math.abs(loopArea(l)) && insidePoly(l[0], m)).length,
    ),
    areas = loops.map((l, i) => ({ l, i })).filter(x => depth[x.i] % 2 === 0),
    out = areas.map(a => ({ outer: a.l, holes: [] as V2[][] }));
  loops.forEach((l, i) => {
    if (depth[i] % 2 === 0) return;
    let best = -1,
      ba = Infinity;
    areas.forEach((a, k) => {
      const A = Math.abs(loopArea(a.l));
      if (A > Math.abs(loopArea(l)) && A < ba && insidePoly(l[0], a.l)) {
        ba = A;
        best = k;
      }
    });
    if (best >= 0) out[best].holes.push(l);
  });
  return out;
}
function outlineText(o: LetterOptions, font: Font): Glyphs {
  // the size that makes a capital H the asked height
  const hb = flatten(font.charToGlyph('H').getPath(0, 0, 1000).commands as any).flat(),
    capPer1000 = Math.max(...hb.map(p => -p[1])) - Math.min(...hb.map(p => -p[1])) || 700,
    size = (o.height / capPer1000) * 1000,
    gap = o.spacing ?? 0,
    lh = o.height * (o.lineGap ?? 1.6),
    letters: Glyphs['letters'] = [];
  o.text.split('\n').forEach((line, li) => {
    const chars = [...line],
      w = font.getAdvanceWidth(line, size) + gap * Math.max(0, chars.length - 1),
      x0 = o.align === 'left' ? 0 : o.align === 'right' ? -w : -w / 2,
      base = -li * lh;
    let x = x0;
    for (const ch of chars) {
      const path = font.charToGlyph(ch).getPath(x, 0, size),
        loops = flatten(path.commands as any).map(l => l.map(([px, py]) => [px, base - py] as V2));
      if (loops.length) letters.push({ strokes: [], areas: areasOf(loops) });
      x += font.getAdvanceWidth(ch, size) + gap;
    }
  });
  return { letters };
}

/** The words as embroidery objects, one thread. Outline fonts need the parsed font. */
export function lettering(
  o: LetterOptions,
  thread: Thread,
  fonts: Partial<Record<LetterFont, Font>> = {},
): EmbObject[] {
  const problem = letteringProblem(o);
  if (problem) throw new Error(problem);
  const stroke = STROKE_FONTS.includes(o.font),
    font = fonts[o.font];
  if (!stroke && !font) throw new Error(`The ${o.font} font hasn't loaded.`);
  const g = stroke ? strokeText(o) : outlineText(o, font!),
    w = o.width ?? (stroke ? satinWidthFor(o.height) : 1),
    out: EmbObject[] = [];
  for (const L of g.letters) {
    if (stroke)
      for (const s of L.strokes) {
        const xs = s.map(p => p[0]),
          ys = s.map(p => p[1]),
          bw = Math.max(...xs) - Math.min(...xs),
          bh = Math.max(...ys) - Math.min(...ys);
        if (o.kind === 'satin' && Math.max(bw, bh) < w * 2) {
          // a dot (drawn in the font as a tiny diamond): one short satin bar across it
          const cy = (Math.max(...ys) + Math.min(...ys)) / 2,
            half = Math.max(bw, w) / 2,
            cx = (Math.max(...xs) + Math.min(...xs)) / 2;
          out.push({
            kind: 'satin',
            thread,
            outer: [
              [cx - half, cy],
              [cx + half, cy],
            ],
            width: Math.max(bh, w),
            pull: 0.15,
            spacing: 0.35,
          });
          continue;
        }
        if (o.kind === 'satin')
          for (const r of smoothRuns(s))
            out.push({ kind: 'satin', thread, outer: r, width: w, pull: 0.15, spacing: 0.35 });
        else
          out.push({ kind: 'run', thread, outer: s, length: Math.min(1.5, Math.max(0.8, o.height / 8)), triple: true });
      }
    else
      for (const a of L.areas) {
        if (o.kind === 'fill')
          out.push({ kind: 'fill', thread, outer: a.outer, holes: a.holes, angle: 30, spacing: 0.4, length: 3 });
        else if (o.kind === 'satin')
          out.push({ kind: 'satin', thread, outer: a.outer, holes: a.holes, closed: true, width: w });
        else out.push({ kind: 'run', thread, outer: a.outer, holes: a.holes, closed: true, length: 1.5, triple: true });
      }
  }
  return out;
}
